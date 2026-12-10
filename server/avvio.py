"""Avvia il server (HTTP per questo computer, HTTPS per gli altri dispositivi) e apre il browser."""
from __future__ import annotations

import asyncio
import datetime as dt
import ipaddress
import socket
import sys
import threading
import time
import webbrowser
from pathlib import Path
import os

# B34: i modelli (Whisper, Chatterbox) stanno nella cartella dell'app, così si copiano insieme all'app
os.environ.setdefault("HF_HUB_CACHE", str(Path(__file__).resolve().parent.parent / "modelli" / "huggingface"))

sys.path.insert(0, str(Path(__file__).resolve().parent))

import uvicorn  # noqa: E402

import app as applicazione  # noqa: E402

CFG = applicazione.CFG
CERT_DIR = applicazione.DATI / "certificato"


def crea_certificato() -> tuple[Path, Path] | None:
    """Certificato auto-firmato: serve perche' Chrome permette il microfono solo su HTTPS (o localhost)."""
    cert, chiave = CERT_DIR / "cert.pem", CERT_DIR / "chiave.pem"
    ips = applicazione.indirizzi_locali()
    marker = CERT_DIR / "ip.txt"
    if cert.is_file() and chiave.is_file() and marker.is_file() and marker.read_text() == ",".join(ips):
        return cert, chiave
    try:
        from cryptography import x509
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        from cryptography.x509.oid import NameOID
    except ImportError:
        print("  (pacchetto 'cryptography' mancante: HTTPS non disponibile)")
        return None
    CERT_DIR.mkdir(parents=True, exist_ok=True)
    k = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    nome = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "App Apprendimento Guidato")])
    san = [x509.DNSName("localhost"), x509.DNSName(socket.gethostname()), x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]
    for ip in ips:
        try:
            san.append(x509.IPAddress(ipaddress.ip_address(ip)))
        except ValueError:
            pass
    adesso = dt.datetime.now(dt.timezone.utc)
    c = (x509.CertificateBuilder().subject_name(nome).issuer_name(nome).public_key(k.public_key())
         .serial_number(x509.random_serial_number()).not_valid_before(adesso - dt.timedelta(days=1))
         .not_valid_after(adesso + dt.timedelta(days=3650))
         .add_extension(x509.SubjectAlternativeName(san), critical=False)
         .sign(k, hashes.SHA256()))
    cert.write_bytes(c.public_bytes(serialization.Encoding.PEM))
    chiave.write_bytes(k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.TraditionalOpenSSL,
                                       serialization.NoEncryption()))
    marker.write_text(",".join(ips))
    return cert, chiave


def apri_socket(porta: int) -> socket.socket | None:
    """Apre la porta in modo ESCLUSIVO: se un altro programma la usa, non la condivide (vedi nota tecnica
    in "Porte di rete utilizzate.txt"). Restituisce None se la porta e' occupata."""
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        s.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    try:
        s.bind(("0.0.0.0", porta))
    except OSError:
        s.close()
        return None
    s.listen(128)
    s.set_inheritable(True)
    return s


def e_questa_app(porta: int) -> bool:
    """La porta occupata e' di questa stessa app gia' avviata?"""
    import json
    import urllib.request
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{porta}/api/sistema", timeout=2) as r:
            return "whisper" in json.loads(r.read())
    except Exception:
        return False


def servi(cfg: uvicorn.Config, sock: socket.socket) -> uvicorn.Server:
    srv = uvicorn.Server(cfg)
    srv.install_signal_handlers = lambda: None
    threading.Thread(target=lambda: asyncio.run(srv.serve(sockets=[sock])), daemon=True).start()
    return srv


def main():
    porta = int(CFG["porta"])
    porta_https = int(CFG["porta_https"])
    print()
    print("  ==============================================")
    print("   Apprendimento Guidato")
    print("  ==============================================")

    sock = apri_socket(porta)
    if sock is None:
        if e_questa_app(porta):
            print("\n  L'app e' gia' avviata. Apro il browser.")
            webbrowser.open(f"http://localhost:{porta}")
            time.sleep(2)
            return
        print(f"\n  ERRORE: la porta {porta} e' gia' usata da un altro programma.")
        print("  Scegli un'altra porta libera (vedi 'Porte di rete utilizzate.txt') e scrivila in")
        print("  impostazioni_server.json (\"porta\") oppure nella variabile APPRENDIMENTO_PORT.")
        input("\n  Premi Invio per chiudere...")
        sys.exit(1)

    try:
        applicazione.backup_automatico()
    except Exception as e:
        print("  Backup automatico non riuscito:", e)

    server_https = None
    if CFG.get("https", True):
        cc = crea_certificato()
        sock_https = apri_socket(porta_https) if cc else None
        if cc and sock_https is None:
            print(f"  Attenzione: la porta {porta_https} (HTTPS, per il microfono dagli altri dispositivi) e' occupata.")
        if sock_https:
            cfg_https = uvicorn.Config(applicazione.app, host="0.0.0.0", port=porta_https, log_level="warning",
                                       ssl_certfile=str(cc[0]), ssl_keyfile=str(cc[1]))
            server_https = servi(cfg_https, sock_https)
            applicazione.STATO_SERVER["https_attivo"] = True

    print(f"\n  Su questo computer:   http://localhost:{porta}")
    for ip in applicazione.indirizzi_locali():
        if server_https:
            print(f"  Da tablet/telefono:   https://{ip}:{porta_https}   (accetta l'avviso di sicurezza la prima volta)")
        print(f"  (senza microfono):    http://{ip}:{porta}")
    print("\n  Per chiudere l'app chiudi questa finestra.\n")

    if CFG.get("whisper_precarica", True):
        applicazione.trascrittore.carica_in_background()

    # B53: a ogni avvio controlla se su GitHub c'è una versione nuova (l'app la mostra nella testata e nella home)
    def controlla_aggiornamenti():
        try:
            r = applicazione.aggiornamenti.controlla(CFG, forza=True)
            if r.get("nuova"):
                print(f"  🎉 È disponibile la versione {r['ultima']} di Apprendimento Guidato: Impostazioni → Aggiornamenti.\n")
        except Exception:  # noqa: BLE001 – senza internet si riprova al prossimo avvio
            pass
    threading.Thread(target=controlla_aggiornamenti, daemon=True).start()

    if CFG.get("apri_browser", True) and "--no-browser" not in sys.argv:
        def apri():
            time.sleep(1.5)
            webbrowser.open(f"http://localhost:{porta}")
        threading.Thread(target=apri, daemon=True).start()

    server = uvicorn.Server(uvicorn.Config(applicazione.app, host="0.0.0.0", port=porta, log_level="warning"))
    asyncio.run(server.serve(sockets=[sock]))


if __name__ == "__main__":
    main()
