"""Confirm the configured project is the backend used by the public app."""
import os
import re
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen

origin = "https://secret-santa-navy-gamma.vercel.app/"
hostname = urlsplit(origin).hostname


class EntryScripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = set()

    def handle_starttag(self, tag, attrs):
        src = dict(attrs).get("src")
        if tag == "script" and src:
            url = urljoin(origin, src)
            parsed = urlsplit(url)
            if parsed.scheme == "https" and parsed.netloc == hostname and parsed.path.startswith("/_next/static/"):
                self.urls.add(url)


def read_public(url):
    with urlopen(Request(url, headers={"Cache-Control": "no-cache"}), timeout=12) as response:
        final = urlsplit(response.geturl())
        if final.scheme != "https" or final.netloc != hostname:
            raise ValueError("Redirect fuori dal dominio di produzione.")
        return response.read(4_000_000).decode("utf-8", errors="replace")


def main():
    ref = os.environ.get("SUPABASE_PROJECT_REF", "")
    pooler = os.environ.get("SUPABASE_POOLER_HOST", "")
    if not re.fullmatch(r"[a-z0-9]{20}", ref) or not re.fullmatch(r"[a-z0-9-]+\.pooler\.supabase\.com", pooler):
        raise SystemExit("Project ref o host del Session pooler mancante o non valido.")

    parser = EntryScripts()
    refs = set()
    try:
        parser.feed(read_public(origin))
        for asset in parser.urls:
            refs.update(re.findall(r"https://([a-z0-9]{20})\.supabase\.co\b", read_public(asset)))
    except (OSError, ValueError) as error:
        raise SystemExit("Impossibile verificare il backend sul dominio pubblico.") from error

    if refs != {ref}:
        raise SystemExit("Il backend pubblico non coincide in modo univoco con il progetto autorizzato. Connessione DB interrotta.")
    print("Il progetto configurato coincide con quello usato da Sottolalbero in produzione.")


if __name__ == "__main__":
    main()
