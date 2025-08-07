const database = require('../config/database');

class User {
  constructor(data) {
    this.id = data.id;
    this.telegram_user_id = data.telegram_user_id;
    this.username = data.username;
    this.first_name = data.first_name;
    this.role = data.role;
    this.phone = data.phone;
    this.verified = data.verified;
    this.balance = data.balance;
    this.registered_at = data.registered_at;
    this.updated_at = data.updated_at;
  }

  static async findByTelegramId(telegramUserId) {
    try {
      const row = await database.get(
        'SELECT * FROM users WHERE telegram_user_id = ?',
        [telegramUserId]
      );
      return row ? new User(row) : null;
    } catch (error) {
      console.error('Error finding user by telegram ID:', error);
      throw error;
    }
  }

  static async create(userData) {
    try {
      const result = await database.run(
        `INSERT INTO users (telegram_user_id, username, first_name, role, phone, verified)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          userData.telegram_user_id,
          userData.username || null,
          userData.first_name || null,
          userData.role,
          userData.phone || null,
          userData.verified || false
        ]
      );

      const user = await database.get('SELECT * FROM users WHERE id = ?', [result.id]);
      return new User(user);
    } catch (error) {
      console.error('Error creating user:', error);
      throw error;
    }
  }

  async update(updates) {
    try {
      const fields = [];
      const values = [];
      
      Object.keys(updates).forEach(key => {
        if (updates[key] !== undefined) {
          fields.push(`${key} = ?`);
          values.push(updates[key]);
        }
      });

      if (fields.length === 0) return this;

      fields.push('updated_at = CURRENT_TIMESTAMP');
      values.push(this.id);

      await database.run(
        `UPDATE users SET ${fields.join(', ')} WHERE id = ?`,
        values
      );

      // Refresh the user data
      const updated = await database.get('SELECT * FROM users WHERE id = ?', [this.id]);
      Object.assign(this, updated);
      
      return this;
    } catch (error) {
      console.error('Error updating user:', error);
      throw error;
    }
  }

  async updateBalance(amount) {
    try {
      await database.run(
        'UPDATE users SET balance = balance + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [amount, this.id]
      );
      this.balance += amount;
      return this;
    } catch (error) {
      console.error('Error updating user balance:', error);
      throw error;
    }
  }

  static async getAll() {
    try {
      const rows = await database.all('SELECT * FROM users ORDER BY registered_at DESC');
      return rows.map(row => new User(row));
    } catch (error) {
      console.error('Error getting all users:', error);
      throw error;
    }
  }

  toJSON() {
    return {
      id: this.id,
      telegram_user_id: this.telegram_user_id,
      username: this.username,
      first_name: this.first_name,
      role: this.role,
      phone: this.phone,
      verified: this.verified,
      balance: this.balance,
      registered_at: this.registered_at,
      updated_at: this.updated_at
    };
  }
}

module.exports = User;