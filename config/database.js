const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

class Database {
  constructor() {
    this.db = null;
    this.dbPath = path.join(__dirname, '..', 'data', 'agorahub.db');
    this.isConnected = false;
  }

  async connect() {
    try {
      // Ensure data directory exists
      const dataDir = path.dirname(this.dbPath);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }

      return new Promise((resolve, reject) => {
        this.db = new sqlite3.Database(this.dbPath, (err) => {
          if (err) {
            console.error('Database connection error:', err);
            reject(err);
          } else {
            console.log('✅ Connected to SQLite database');
            this.isConnected = true;
            resolve();
          }
        });
      });
    } catch (error) {
      console.error('Database connection failed:', error);
      throw error;
    }
  }

  async runMigrations() {
    if (!this.isConnected) {
      throw new Error('Database not connected');
    }

    const migrations = [
      `CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        telegram_user_id INTEGER UNIQUE NOT NULL,
        username TEXT,
        first_name TEXT,
        role TEXT CHECK(role IN ('client', 'requester')) NOT NULL,
        phone TEXT,
        verified BOOLEAN DEFAULT FALSE,
        balance REAL DEFAULT 0.0,
        registered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`,
      
      `CREATE TABLE IF NOT EXISTS ads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        creator_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        type TEXT CHECK(type IN ('service_offer', 'task_request')) NOT NULL,
        status TEXT CHECK(status IN ('pending', 'published', 'rejected', 'completed', 'cancelled')) DEFAULT 'pending',
        price_from REAL,
        price_to REAL,
        tags TEXT,
        districts TEXT,
        views INTEGER DEFAULT 0,
        responses INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (creator_id) REFERENCES users (id)
      )`,
      
      `CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        ad_id INTEGER NOT NULL,
        amount REAL NOT NULL,
        currency TEXT DEFAULT 'RUB',
        status TEXT CHECK(status IN ('pending', 'completed', 'failed', 'refunded')) DEFAULT 'pending',
        payment_provider TEXT,
        payment_id TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users (id),
        FOREIGN KEY (ad_id) REFERENCES ads (id)
      )`,
      
      `CREATE TABLE IF NOT EXISTS chat_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT UNIQUE NOT NULL,
        ad_id INTEGER NOT NULL,
        client_id INTEGER NOT NULL,
        requester_id INTEGER NOT NULL,
        status TEXT CHECK(status IN ('active', 'ended')) DEFAULT 'active',
        started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        ended_at DATETIME,
        FOREIGN KEY (ad_id) REFERENCES ads (id),
        FOREIGN KEY (client_id) REFERENCES users (id),
        FOREIGN KEY (requester_id) REFERENCES users (id)
      )`,
      
      `CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        sender_id INTEGER NOT NULL,
        message_text TEXT NOT NULL,
        message_type TEXT DEFAULT 'text',
        sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (session_id) REFERENCES chat_sessions (session_id),
        FOREIGN KEY (sender_id) REFERENCES users (id)
      )`,
      
      `CREATE INDEX IF NOT EXISTS idx_users_telegram_id ON users(telegram_user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_ads_creator ON ads(creator_id)`,
      `CREATE INDEX IF NOT EXISTS idx_ads_status ON ads(status)`,
      `CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_chat_sessions_active ON chat_sessions(status)`,
      `CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id)`
    ];

    for (const migration of migrations) {
      await this.run(migration);
    }

    console.log('✅ Database migrations completed');
  }

  async run(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.run(sql, params, function(err) {
        if (err) {
          console.error('Database run error:', err);
          reject(err);
        } else {
          resolve({ id: this.lastID, changes: this.changes });
        }
      });
    });
  }

  async get(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.get(sql, params, (err, row) => {
        if (err) {
          console.error('Database get error:', err);
          reject(err);
        } else {
          resolve(row);
        }
      });
    });
  }

  async all(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.all(sql, params, (err, rows) => {
        if (err) {
          console.error('Database all error:', err);
          reject(err);
        } else {
          resolve(rows);
        }
      });
    });
  }

  async close() {
    if (this.db) {
      return new Promise((resolve) => {
        this.db.close((err) => {
          if (err) {
            console.error('Database close error:', err);
          } else {
            console.log('✅ Database connection closed');
          }
          this.isConnected = false;
          resolve();
        });
      });
    }
  }
}

module.exports = new Database();