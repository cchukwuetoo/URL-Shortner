import express from 'express';
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import QRCode from 'qrcode';
import crypto from 'crypto';

const app = express();
app.use(express.json());

const PORT = 3000;
const BASE_URL = `http://localhost:${PORT}`;

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_FILE = join(__dirname, 'DB.json');

let db = existsSync(DB_FILE) ? JSON.parse(readFileSync(DB_FILE, 'utf-8')) : {};

let saveTimeout = null;
function bufferedSave() {
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(() => {
        if (!db || typeof db !== 'object') {
            console.error('[DB] Skipped save — db is not valid:', db);
            return;
        }
        const content = JSON.stringify(db, null, 2);
        writeFileSync(DB_FILE, content, 'utf-8');
        console.log('[DB] Saved successfully to', DB_FILE);
    }, 500);
}

function generateShortCode() {
    return crypto.randomBytes(3).toString('hex');
}

function generatePin() {
    return String(Math.floor(1000 + Math.random() * 9000));
}

app.post('/shorten', async (req, res) => {
    const { url } = req.body;

    if (!url) {
        return res.status(400).json({ error: 'Please provide a url in the request body.' });
    }

    const shortCode = generateShortCode();
    const pin = generatePin();
    const shortUrl = `${BASE_URL}/${shortCode}`;

    db[shortCode] = {
        originalUrl: url,
        pin: pin,
        created: new Date().toISOString(),
        clicks: [],
    };

    console.log('[DB] Added entry:', shortCode, db[shortCode]);
    bufferedSave();

    const qrCode = await QRCode.toDataURL(shortUrl);

    return res.status(201).json({ shortUrl, pin, qrCode });
});

app.post('/:code', (req, res) => {
    const { pin, device } = req.body;
    const code = req.params.code;
    const record = db[code];

    console.log('[Redirect] Looking up code:', code);
    console.log('[Redirect] db keys:', Object.keys(db));

    if (!record) {
        return res.status(404).json({ error: 'Link not found.' });
    }

    if (pin !== record.pin) {
        return res.status(400).json({ error: 'Wrong PIN. Try again.' });
    }

    record.clicks.push({
        device: device || 'unknown',
        at: new Date().toISOString(),
    });

    bufferedSave();

    return res.redirect(302, record.originalUrl);
});

// GET /urls  — returns all shortened links
app.get('/urls', (req, res) => {
    const allLinks = Object.entries(db).map(([code, record]) => ({
        shortCode: code,
        shortUrl: `${BASE_URL}/${code}`,
        originalUrl: record.originalUrl,
        pin: record.pin,
        created: record.created,
        totalClicks: record.clicks.length,
    }));

    return res.status(200).json(allLinks);
});

app.listen(PORT, () => {
    console.log(`\nRunning at ${BASE_URL}`);
    console.log(`DB file: ${DB_FILE}`);
    console.log(`Loaded ${Object.keys(db).length} existing links from DB\n`);
});