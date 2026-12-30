# MeteoRun 2.0

Prognoza pogody i centrum treningowe dla biegaczy (PWA): indeks warunków, korekta tempa,
kilometraż, kalendarz startów, zużycie butów, import aktywności (FIT/GPX), ostrzeżenia IMGW/RSO.

## Uruchomienie lokalnie

```bash
npm install
npm run dev        # http://localhost:3000
```

## Architektura

Aplikacja **nie zawiera własnych kluczy API**. Prognozę pobiera się z wielu dostawców
(warstwa w `src/utils/weatherProviders.ts`), a użytkownik może w Ustawieniach → Pogoda
wybrać dostawcę lub wpisać **własny, darmowy klucz WeatherAPI** (zapisywany tylko w jego
przeglądarce — localStorage — i wysyłany wyłącznie do `api.weatherapi.com`).

| Dostawca | Klucz | Uwagi |
|---|---|---|
| WeatherAPI.com | własny (wpisywany w przeglądarce) | prognoza 10 dni, AQI, oficjalne alerty |
| Open-Meteo | brak | domyślny w trybie Auto; uzupełnia też dni wykraczające poza zakres innych dostawców |
| yr.no (MET Norway) | brak | wywoływany wprost z przeglądarki (Origin/Referer zamiast User-Agent) |
| wttr.in | brak | 3 dni co 3 h + astronomia |
| Bright Sky (DWD) | brak | dane niemieckiej służby meteo, prognozy globalne |
| 7Timer! (GFS) | brak | API bez CORS — zapytania przez Workera (`/7timer`) |

Wszystkie adaptery normalizują dane do formatu WeatherAPI (`WeatherApiResponse`), więc reszta
aplikacji nie wie, który dostawca odpowiedział. Tryb **Auto** próbuje dostawców po kolei
(WeatherAPI, jeśli jest klucz, potem dostawcy bezkluczowi) i zostaje przy pierwszym, który odpowie.

Źródła ostrzeżeń i 7Timer! obsługiwane są przez proxy na Cloudflare Workers (`/worker`):

| Endpoint | Źródło |
|---|---|
| `GET /7timer?lat=&lon=[&product=civil]` | 7Timer! `api.pl` (JSON) |
| `GET /rso` | TVP RSO (JSON) |
| `GET /imgw` | IMGW – ostrzeżenia meteo |

Adres proxy jest w `src/constants/weather.ts` (`WEATHER_PROXY_BASE`).
Lokalizacja z sieci (`auto:ip`, gdy GPS jest niedostępny) jest rozstrzygana per dostawca: WeatherAPI rozumie
`q=auto:ip` ze własnym kluczem, a dostawcy bezkluczowi dostają współrzędne z IP odwiedzającego
(`ipapi.co`).

## Wdrożenie Workera

```bash
cd worker
npm install
# w wrangler.toml ustaw ALLOWED_ORIGINS (domeny, z których działa aplikacja)
npx wrangler deploy
```

Worker nie potrzebuje już sekretów. Jeśli w projekcie Cloudflare został stary sekret klucza
WeatherAPI, usuń go: `npx wrangler secret delete WEATHER_API_KEY`.

Kod w `worker/` odpowiada wersji działającej na produkcji, więc `wrangler deploy` jest bezpieczne.
Origin spoza `ALLOWED_ORIGINS` dostaje odpowiedź 403.

Lokalnie: `npx wrangler dev`, a w aplikacji `WEATHER_PROXY_BASE` w `src/constants/weather.ts`
ustaw tymczasowo na `http://localhost:8787`.

## Bezpieczeństwo

Aplikacja i Worker nie zawierają żadnych kluczy API. Klucz WeatherAPI jest własnością każdego
odwiedzającego: trzyma go w localStorage swojej przeglądarki i wysyła wyłącznie do WeatherAPI.