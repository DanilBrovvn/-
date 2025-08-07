const database = require('../config/database');

class Payment {
  constructor(data) {
    this.id = data.id;
    this.user_id = data.user_id;
    this.ad_id = data.ad_id;
    this.amount = data.amount;
    this.currency = data.currency;
    this.status = data.status;
    this.payment_provider = data.payment_provider;
    this.payment_id = data.payment_id;
    this.created_at = data.created_at;
    this.updated_at = data.updated_at;
  }

  static async create(paymentData) {
    try {
      const result = await database.run(
        `INSERT INTO payments (user_id, ad_id, amount, currency, payment_provider, payment_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          paymentData.user_id,
          paymentData.ad_id,
          paymentData.amount,
          paymentData.currency || 'RUB',
          paymentData.payment_provider || null,
          paymentData.payment_id || null
        ]
      );

      const payment = await database.get('SELECT * FROM payments WHERE id = ?', [result.id]);
      return new Payment(payment);
    } catch (error) {
      console.error('Error creating payment:', error);
      throw error;
    }
  }

  static async findById(id) {
    try {
      const row = await database.get('SELECT * FROM payments WHERE id = ?', [id]);
      return row ? new Payment(row) : null;
    } catch (error) {
      console.error('Error finding payment by ID:', error);
      throw error;
    }
  }

  static async findByPaymentId(paymentId) {
    try {
      const row = await database.get('SELECT * FROM payments WHERE payment_id = ?', [paymentId]);
      return row ? new Payment(row) : null;
    } catch (error) {
      console.error('Error finding payment by payment ID:', error);
      throw error;
    }
  }

  static async findByUser(userId) {
    try {
      const rows = await database.all(
        'SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC',
        [userId]
      );
      return rows.map(row => new Payment(row));
    } catch (error) {
      console.error('Error finding payments by user:', error);
      throw error;
    }
  }

  static async findByAd(adId) {
    try {
      const rows = await database.all(
        'SELECT * FROM payments WHERE ad_id = ? ORDER BY created_at DESC',
        [adId]
      );
      return rows.map(row => new Payment(row));
    } catch (error) {
      console.error('Error finding payments by ad:', error);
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
        `UPDATE payments SET ${fields.join(', ')} WHERE id = ?`,
        values
      );

      // Refresh the payment data
      const updated = await database.get('SELECT * FROM payments WHERE id = ?', [this.id]);
      Object.assign(this, updated);
      
      return this;
    } catch (error) {
      console.error('Error updating payment:', error);
      throw error;
    }
  }

  toJSON() {
    return {
      id: this.id,
      user_id: this.user_id,
      ad_id: this.ad_id,
      amount: this.amount,
      currency: this.currency,
      status: this.status,
      payment_provider: this.payment_provider,
      payment_id: this.payment_id,
      created_at: this.created_at,
      updated_at: this.updated_at
    };
  }
}

module.exports = Payment;