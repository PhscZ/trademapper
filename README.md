# Caravaneer 2 Trade Map

A small Flask + SQLite web app: click the map to found cities, click a city
to edit its BUY / SELL trade lists. Everything is saved permanently to a
local SQLite database file (`trade_map.db`), created automatically on first run.

## Run locally

```bash
pip install -r requirements.txt
python app.py
```

Then open http://127.0.0.1:5000 in your browser.

## Deploy on PythonAnywhere

1. Upload this whole folder.
2. Point your web app's WSGI file to import `app` from `app.py`
   (same pattern as your other Flask apps — `from app import app as application`).
3. `trade_map.db` will be created next to `app.py` on first request.

## Data model

- `cities`: id, name, x, y (as % position on the map), notes
- `items`: id, city_id, kind ('buy'/'sell'), name, price

All city/item CRUD goes through `/api/cities` and `/api/cities/<id>/items`
(see `app.py`), so it's easy to extend — e.g. add authentication, multiple
maps, or price history later.
