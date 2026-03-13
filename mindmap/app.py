#!/usr/bin/env python3
"""Local Mind Map Tool - Flask + SQLite backend"""

import sqlite3
import json
import os
import webbrowser
import threading
from flask import Flask, render_template, request, jsonify, redirect, url_for

app = Flask(__name__)
DB_PATH = os.path.join(os.path.dirname(__file__), 'mindmaps.db')


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    conn.executescript('''
        CREATE TABLE IF NOT EXISTS mind_maps (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS nodes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            mind_map_id INTEGER NOT NULL,
            parent_id INTEGER,
            content TEXT NOT NULL DEFAULT 'New Node',
            pos_x REAL DEFAULT 0,
            pos_y REAL DEFAULT 0,
            color TEXT DEFAULT '#4A90D9',
            font_size INTEGER DEFAULT 14,
            FOREIGN KEY (mind_map_id) REFERENCES mind_maps(id) ON DELETE CASCADE,
            FOREIGN KEY (parent_id) REFERENCES nodes(id) ON DELETE CASCADE
        );
    ''')
    conn.commit()
    conn.close()


# ── Mind Maps CRUD ──────────────────────────────────────────────────────────

@app.route('/')
def index():
    conn = get_db()
    maps = conn.execute(
        'SELECT * FROM mind_maps ORDER BY updated_at DESC'
    ).fetchall()
    conn.close()
    return render_template('index.html', maps=maps)


@app.route('/maps', methods=['POST'])
def create_map():
    title = request.json.get('title', '新しいマインドマップ')
    conn = get_db()
    cur = conn.execute('INSERT INTO mind_maps (title) VALUES (?)', (title,))
    map_id = cur.lastrowid
    # Create root node
    conn.execute(
        'INSERT INTO nodes (mind_map_id, parent_id, content, pos_x, pos_y, color) VALUES (?, NULL, ?, 600, 400, ?)',
        (map_id, title, '#E8532B')
    )
    conn.commit()
    conn.close()
    return jsonify({'id': map_id})


@app.route('/maps/<int:map_id>', methods=['DELETE'])
def delete_map(map_id):
    conn = get_db()
    conn.execute('DELETE FROM mind_maps WHERE id = ?', (map_id,))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


@app.route('/maps/<int:map_id>/rename', methods=['POST'])
def rename_map(map_id):
    title = request.json.get('title', '')
    conn = get_db()
    conn.execute('UPDATE mind_maps SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', (title, map_id))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


# ── Editor page ──────────────────────────────────────────────────────────────

@app.route('/editor/<int:map_id>')
def editor(map_id):
    conn = get_db()
    mind_map = conn.execute('SELECT * FROM mind_maps WHERE id = ?', (map_id,)).fetchone()
    conn.close()
    if not mind_map:
        return redirect(url_for('index'))
    return render_template('editor.html', map=mind_map)


# ── Nodes API ────────────────────────────────────────────────────────────────

@app.route('/api/maps/<int:map_id>/nodes')
def get_nodes(map_id):
    conn = get_db()
    rows = conn.execute(
        'SELECT * FROM nodes WHERE mind_map_id = ?', (map_id,)
    ).fetchall()
    conn.close()
    nodes = [dict(r) for r in rows]
    return jsonify(nodes)


@app.route('/api/nodes', methods=['POST'])
def create_node():
    data = request.json
    conn = get_db()
    cur = conn.execute(
        'INSERT INTO nodes (mind_map_id, parent_id, content, pos_x, pos_y, color, font_size) VALUES (?,?,?,?,?,?,?)',
        (data['mind_map_id'], data.get('parent_id'), data.get('content', 'New Node'),
         data.get('pos_x', 0), data.get('pos_y', 0),
         data.get('color', '#4A90D9'), data.get('font_size', 14))
    )
    node_id = cur.lastrowid
    conn.execute('UPDATE mind_maps SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', (data['mind_map_id'],))
    conn.commit()
    conn.close()
    return jsonify({'id': node_id})


@app.route('/api/nodes/<int:node_id>', methods=['PATCH'])
def update_node(node_id):
    data = request.json
    conn = get_db()
    fields = []
    values = []
    for key in ('content', 'pos_x', 'pos_y', 'color', 'font_size', 'parent_id'):
        if key in data:
            fields.append(f'{key} = ?')
            values.append(data[key])
    if fields:
        values.append(node_id)
        conn.execute(f'UPDATE nodes SET {", ".join(fields)} WHERE id = ?', values)
        # Update map's updated_at
        row = conn.execute('SELECT mind_map_id FROM nodes WHERE id = ?', (node_id,)).fetchone()
        if row:
            conn.execute('UPDATE mind_maps SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', (row['mind_map_id'],))
        conn.commit()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/nodes/<int:node_id>', methods=['DELETE'])
def delete_node(node_id):
    conn = get_db()
    # Get mind_map_id before deletion
    row = conn.execute('SELECT mind_map_id FROM nodes WHERE id = ?', (node_id,)).fetchone()
    # Recursively collect descendant ids
    def collect_descendants(nid):
        children = conn.execute('SELECT id FROM nodes WHERE parent_id = ?', (nid,)).fetchall()
        ids = [nid]
        for c in children:
            ids.extend(collect_descendants(c['id']))
        return ids
    ids = collect_descendants(node_id)
    conn.execute(f'DELETE FROM nodes WHERE id IN ({",".join("?" * len(ids))})', ids)
    if row:
        conn.execute('UPDATE mind_maps SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', (row['mind_map_id'],))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/nodes/batch', methods=['PATCH'])
def batch_update_nodes():
    """Update multiple node positions at once (for drag operations)."""
    updates = request.json  # list of {id, pos_x, pos_y}
    conn = get_db()
    for u in updates:
        conn.execute('UPDATE nodes SET pos_x = ?, pos_y = ? WHERE id = ?',
                     (u['pos_x'], u['pos_y'], u['id']))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


if __name__ == '__main__':
    init_db()
    print('=' * 50)
    print('  マインドマップツール起動中...')
    print('  ブラウザで開く: http://localhost:5050')
    print('  終了: Ctrl+C')
    print('=' * 50)
    # Open browser after short delay
    def open_browser():
        import time
        time.sleep(1)
        webbrowser.open('http://localhost:5050')
    threading.Thread(target=open_browser, daemon=True).start()
    app.run(host='localhost', port=5050, debug=False)
