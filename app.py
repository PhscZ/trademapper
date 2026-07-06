import sqlite3
from pathlib import Path

from flask import Flask, g, jsonify, render_template, request

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "trade_map.db"

app = Flask(__name__)


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


@app.teardown_appcontext
def close_db(exception=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    db = sqlite3.connect(DB_PATH)
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS cities (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            x REAL NOT NULL,
            y REAL NOT NULL,
            notes TEXT DEFAULT ''
        )
        """
    )
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            city_id INTEGER NOT NULL,
            kind TEXT NOT NULL CHECK (kind IN ('buy', 'sell')),
            name TEXT NOT NULL,
            price TEXT DEFAULT '',
            position INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY (city_id) REFERENCES cities (id) ON DELETE CASCADE
        )
        """
    )
    db.commit()

    # Lightweight migration for databases created before price/position existed.
    existing_cols = {row[1] for row in db.execute("PRAGMA table_info(items)").fetchall()}
    if "price" not in existing_cols:
        db.execute("ALTER TABLE items ADD COLUMN price TEXT DEFAULT ''")
    if "position" not in existing_cols:
        db.execute("ALTER TABLE items ADD COLUMN position INTEGER NOT NULL DEFAULT 0")
        db.execute(
            """
            UPDATE items SET position = (
                SELECT COUNT(*) FROM items AS earlier
                WHERE earlier.city_id = items.city_id
                  AND earlier.kind = items.kind
                  AND earlier.id < items.id
            )
            """
        )
    db.commit()
    db.close()


def city_to_dict(db, city_row):
    items = db.execute(
        "SELECT id, kind, name, price, position FROM items WHERE city_id = ? ORDER BY position ASC, id ASC",
        (city_row["id"],),
    ).fetchall()
    buy = [dict(i) for i in items if i["kind"] == "buy"]
    sell = [dict(i) for i in items if i["kind"] == "sell"]
    return {
        "id": city_row["id"],
        "name": city_row["name"],
        "x": city_row["x"],
        "y": city_row["y"],
        "notes": city_row["notes"],
        "buy": buy,
        "sell": sell,
    }


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/cities", methods=["GET"])
def list_cities():
    db = get_db()
    rows = db.execute("SELECT * FROM cities ORDER BY id").fetchall()
    return jsonify([city_to_dict(db, r) for r in rows])


@app.route("/api/cities", methods=["POST"])
def create_city():
    data = request.get_json(force=True) or {}
    name = (data.get("name") or "Unnamed").strip() or "Unnamed"
    x = float(data.get("x", 50))
    y = float(data.get("y", 50))
    db = get_db()
    cur = db.execute(
        "INSERT INTO cities (name, x, y, notes) VALUES (?, ?, ?, ?)",
        (name, x, y, ""),
    )
    db.commit()
    row = db.execute("SELECT * FROM cities WHERE id = ?", (cur.lastrowid,)).fetchone()
    return jsonify(city_to_dict(db, row)), 201


@app.route("/api/cities/<int:city_id>", methods=["PATCH"])
def update_city(city_id):
    data = request.get_json(force=True) or {}
    db = get_db()
    row = db.execute("SELECT * FROM cities WHERE id = ?", (city_id,)).fetchone()
    if row is None:
        return jsonify({"error": "not found"}), 404

    name = data.get("name", row["name"])
    x = data.get("x", row["x"])
    y = data.get("y", row["y"])
    notes = data.get("notes", row["notes"])

    db.execute(
        "UPDATE cities SET name = ?, x = ?, y = ?, notes = ? WHERE id = ?",
        (name, x, y, notes, city_id),
    )
    db.commit()
    row = db.execute("SELECT * FROM cities WHERE id = ?", (city_id,)).fetchone()
    return jsonify(city_to_dict(db, row))


@app.route("/api/cities/<int:city_id>", methods=["DELETE"])
def delete_city(city_id):
    db = get_db()
    db.execute("DELETE FROM cities WHERE id = ?", (city_id,))
    db.commit()
    return jsonify({"ok": True})


@app.route("/api/cities/<int:city_id>/items", methods=["POST"])
def add_item(city_id):
    data = request.get_json(force=True) or {}
    kind = data.get("kind")
    name = (data.get("name") or "").strip()
    price = (data.get("price") or "").strip()

    if kind not in ("buy", "sell") or not name:
        return jsonify({"error": "kind must be buy/sell and name is required"}), 400

    db = get_db()
    city = db.execute("SELECT id FROM cities WHERE id = ?", (city_id,)).fetchone()
    if city is None:
        return jsonify({"error": "city not found"}), 404

    next_pos = db.execute(
        "SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM items WHERE city_id = ? AND kind = ?",
        (city_id, kind),
    ).fetchone()["next_pos"]

    cur = db.execute(
        "INSERT INTO items (city_id, kind, name, price, position) VALUES (?, ?, ?, ?, ?)",
        (city_id, kind, name, price, next_pos),
    )
    db.commit()
    item = db.execute("SELECT * FROM items WHERE id = ?", (cur.lastrowid,)).fetchone()
    return jsonify(dict(item)), 201


@app.route("/api/items/<int:item_id>", methods=["PATCH"])
def update_item(item_id):
    data = request.get_json(force=True) or {}
    db = get_db()
    row = db.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
    if row is None:
        return jsonify({"error": "not found"}), 404

    name = data.get("name", row["name"])
    price = data.get("price", row["price"])
    if isinstance(name, str):
        name = name.strip() or row["name"]

    db.execute(
        "UPDATE items SET name = ?, price = ? WHERE id = ?",
        (name, price, item_id),
    )
    db.commit()
    row = db.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
    return jsonify(dict(row))


@app.route("/api/items/<int:item_id>/move", methods=["POST"])
def move_item(item_id):
    data = request.get_json(force=True) or {}
    direction = data.get("direction")
    if direction not in ("up", "down"):
        return jsonify({"error": "direction must be up or down"}), 400

    db = get_db()
    item = db.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
    if item is None:
        return jsonify({"error": "not found"}), 404

    if direction == "up":
        neighbor = db.execute(
            """
            SELECT * FROM items
            WHERE city_id = ? AND kind = ? AND position < ?
            ORDER BY position DESC LIMIT 1
            """,
            (item["city_id"], item["kind"], item["position"]),
        ).fetchone()
    else:
        neighbor = db.execute(
            """
            SELECT * FROM items
            WHERE city_id = ? AND kind = ? AND position > ?
            ORDER BY position ASC LIMIT 1
            """,
            (item["city_id"], item["kind"], item["position"]),
        ).fetchone()

    if neighbor is not None:
        db.execute("UPDATE items SET position = ? WHERE id = ?", (neighbor["position"], item["id"]))
        db.execute("UPDATE items SET position = ? WHERE id = ?", (item["position"], neighbor["id"]))
        db.commit()

    db2 = get_db()
    city_row = db2.execute("SELECT * FROM cities WHERE id = ?", (item["city_id"],)).fetchone()
    return jsonify(city_to_dict(db2, city_row))


@app.route("/api/items/<int:item_id>", methods=["DELETE"])
def delete_item(item_id):
    db = get_db()
    db.execute("DELETE FROM items WHERE id = ?", (item_id,))
    db.commit()
    return jsonify({"ok": True})


init_db()

if __name__ == "__main__":
    app.run(debug=True, port=5000)
