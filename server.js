const express = require('express');
const cors = require('cors');
const path = require('path');
const mysql = require('mysql2');
const bcrypt = require('bcrypt');
const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- 1. CONNECT TO XAMPP (MySQL) ---
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'sarisari_db',
    multipleStatements: true
});

db.connect((err) => {
    if (err) {
        console.error('Error connecting to XAMPP:', err);
        return;
    }
    console.log('Connected to XAMPP (MySQL) database.');
    initializeDatabase();
});

// --- 2. DATABASE SETUP ---
function initializeDatabase() {
    const tableQueries = `
        CREATE TABLE IF NOT EXISTS products (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(255),
            category VARCHAR(255), -- NEW: Category Column
            price DECIMAL(10, 2),
            stock INT
        );
        CREATE TABLE IF NOT EXISTS sales (
            id INT AUTO_INCREMENT PRIMARY KEY,
            date VARCHAR(255),
            items TEXT,
            total DECIMAL(10, 2),
            cashier VARCHAR(255)
        );
        CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(255) UNIQUE,
            password VARCHAR(255),
            role VARCHAR(50)
        );
    `;

    db.query(tableQueries, (err) => {
        if (err) console.error("Table creation failed:", err);
        else {
            createDefaultUsers();
        }
    });
}

function createDefaultUsers() {
    db.query("SELECT count(*) as count FROM users", (err, results) => {
        if (results[0].count === 0) {
            console.log("Creating default users with HASHED passwords...");
            const adminHash = bcrypt.hashSync("admin123", 10);
            const sellerHash = bcrypt.hashSync("seller123", 10);

            const sql = "INSERT INTO users (username, password, role) VALUES ?";
            const values = [
                ['admin', adminHash, 'admin'],
                ['seller', sellerHash, 'seller']
            ];
            db.query(sql, [values], (err) => {
                if (err) console.error(err);
                else console.log("Default users created securely.");
            });
        }
    });
}

// --- 3. API ROUTES ---

// LOGIN
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    db.query("SELECT * FROM users WHERE username = ?", [username], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        if (results.length === 0) return res.status(401).json({ success: false, message: "User not found" });

        const user = results[0];
        bcrypt.compare(password, user.password, (err, isMatch) => {
            if (isMatch) {
                res.json({ success: true, role: user.role, username: user.username });
            } else {
                res.status(401).json({ success: false, message: "Wrong password" });
            }
        });
    });
});

// GET PRODUCTS
app.get('/api/products', (req, res) => {
    db.query("SELECT * FROM products ORDER BY name ASC", (err, results) => res.json(results));
});

// ADD PRODUCT (Updated with Category)
app.post('/api/products', (req, res) => {
    const { name, category, price, stock } = req.body; // Added category
    db.query("INSERT INTO products (name, category, price, stock) VALUES (?, ?, ?, ?)",
        [name, category, price, stock], (err, result) => {
            if (err) res.status(500).json({ error: err.message });
            else res.json({ id: result.insertId, success: true });
        });
});

// EDIT PRODUCT (Updated with Category)
app.put('/api/products/:id', (req, res) => {
    const { name, category, price, stock } = req.body; // Added category
    db.query("UPDATE products SET name = ?, category = ?, price = ?, stock = ? WHERE id = ?",
        [name, category, price, stock, req.params.id], (err) => {
            if (err) res.status(500).json({ error: err.message });
            else res.json({ success: true });
        });
});

// DELETE PRODUCT
app.delete('/api/products/:id', (req, res) => {
    db.query("DELETE FROM products WHERE id = ?", [req.params.id], (err) => {
        if (err) res.status(500).json({ error: err.message });
        else res.json({ success: true });
    });
});

// CHECKOUT
app.post('/api/checkout', (req, res) => {
    const { cart, cashier } = req.body;
    let totalAmount = 0;
    db.beginTransaction((err) => {
        if (err) return res.status(500).json({ error: err.message });
        let errorOccurred = false;
        let completed = 0;
        cart.forEach((item) => {
            totalAmount += item.price * item.qty;
            db.query("UPDATE products SET stock = stock - ? WHERE id = ?", [item.qty, item.id], (err) => {
                if (err) errorOccurred = true;
                completed++;
                if (completed === cart.length) {
                    if (errorOccurred) {
                        db.rollback(() => res.status(500).json({ error: "Stock update failed" }));
                    } else {
                        db.query("INSERT INTO sales (date, items, total, cashier) VALUES (?, ?, ?, ?)",
                            [new Date().toLocaleString(), JSON.stringify(cart), totalAmount, cashier],
                            (err) => {
                                if (err) db.rollback(() => res.status(500).json({ error: err.message }));
                                else db.commit(() => res.json({ success: true }));
                            });
                    }
                }
            });
        });
    });
});

// OTHER ROUTES
app.get('/api/sales', (req, res) => {
    db.query("SELECT * FROM sales ORDER BY id DESC", (err, results) => res.json(results));
});
app.get('/api/users', (req, res) => {
    db.query("SELECT username, role FROM users", (err, results) => res.json(results));
});
app.post('/api/users', (req, res) => {
    const { username, password, role } = req.body;
    bcrypt.hash(password, 10, (err, hash) => {
        if (err) return res.status(500).json({ error: "Hashing error" });
        db.query("INSERT INTO users (username, password, role) VALUES (?, ?, ?)", [username, hash, role], (err) => {
            if (err) res.status(500).json({ error: err.message });
            else res.json({ success: true });
        });
    });
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Security: Password Hashing Active (Bcrypt)`);
});