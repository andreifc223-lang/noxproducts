require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const dbConfig = process.env.DATABASE_URL;

let pool;

async function initDb() {
    try {
        pool = await mysql.createPool(dbConfig);
        console.log('✅ Conectado ao MySQL no Railway');

        // Criar tabelas se não existirem
        const conn = await pool.getConnection();
        
        await conn.query(`
            CREATE TABLE IF NOT EXISTS settings (
                id VARCHAR(100) PRIMARY KEY,
                value TEXT
            )
        `);

        await conn.query(`
            CREATE TABLE IF NOT EXISTS alliances (
                name VARCHAR(100) PRIMARY KEY
            )
        `);

        await conn.query(`
            CREATE TABLE IF NOT EXISTS items (
                id VARCHAR(100) PRIMARY KEY,
                category VARCHAR(50),
                data JSON
            )
        `);

        conn.release();
    } catch (err) {
        console.error('❌ Erro ao conectar ao MySQL:', err.message);
        process.exit(1);
    }
}

// Endpoints
app.get('/api/data', async (req, res) => {
    try {
        const [itemsRows] = await pool.query('SELECT * FROM items');
        const [alliancesRows] = await pool.query('SELECT * FROM alliances');
        const [settingsRows] = await pool.query('SELECT * FROM settings');

        const items = {};
        itemsRows.forEach(row => {
            if (!items[row.category]) items[row.category] = [];
            items[row.category].push(row.data);
        });

        const settings = {};
        settingsRows.forEach(row => {
            settings[row.id] = row.value;
        });

        res.json({
            items,
            alliances: alliancesRows.map(r => r.name),
            settings
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/save-items', async (req, res) => {
    const { items } = req.body;
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        await conn.query('DELETE FROM items');
        for (const category in items) {
            for (const item of items[category]) {
                await conn.query(
                    'INSERT INTO items (id, category, data) VALUES (?, ?, ?)',
                    [item.id, category, JSON.stringify(item)]
                );
            }
        }
        await conn.commit();
        res.json({ success: true });
    } catch (err) {
        await conn.rollback();
        res.status(500).json({ error: err.message });
    } finally {
        conn.release();
    }
});

app.post('/api/save-alliances', async (req, res) => {
    const { alliances } = req.body;
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        await conn.query('DELETE FROM alliances');
        for (const name of alliances) {
            await conn.query('INSERT INTO alliances (name) VALUES (?)', [name]);
        }
        await conn.commit();
        res.json({ success: true });
    } catch (err) {
        await conn.rollback();
        res.status(500).json({ error: err.message });
    } finally {
        conn.release();
    }
});

app.post('/api/save-settings', async (req, res) => {
    const { key, value } = req.body;
    try {
        await pool.query(
            'INSERT INTO settings (id, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = ?',
            [key, value, value]
        );
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

const PORT = process.env.PORT || 3000;
initDb().then(() => {
    app.listen(PORT, () => {
        console.log(`🚀 Servidor rodando na porta ${PORT}`);
    });
});
