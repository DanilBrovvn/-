const database = require('../config/database');

class Ad {
  constructor(data) {
    this.id = data.id;
    this.creator_id = data.creator_id;
    this.title = data.title;
    this.description = data.description;
    this.type = data.type;
    this.status = data.status;
    this.price_from = data.price_from;
    this.price_to = data.price_to;
    this.tags = data.tags;
    this.districts = data.districts;
    this.views = data.views;
    this.responses = data.responses;
    this.created_at = data.created_at;
    this.updated_at = data.updated_at;
  }

  static async create(adData) {
    try {
      const result = await database.run(
        `INSERT INTO ads (creator_id, title, description, type, price_from, price_to, tags, districts)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          adData.creator_id,
          adData.title,
          adData.description,
          adData.type,
          adData.price_from || null,
          adData.price_to || null,
          adData.tags || null,
          adData.districts || null
        ]
      );

      const ad = await database.get('SELECT * FROM ads WHERE id = ?', [result.id]);
      return new Ad(ad);
    } catch (error) {
      console.error('Error creating ad:', error);
      throw error;
    }
  }

  static async findById(id) {
    try {
      const row = await database.get('SELECT * FROM ads WHERE id = ?', [id]);
      return row ? new Ad(row) : null;
    } catch (error) {
      console.error('Error finding ad by ID:', error);
      throw error;
    }
  }

  static async findByCreator(creatorId) {
    try {
      const rows = await database.all(
        'SELECT * FROM ads WHERE creator_id = ? ORDER BY created_at DESC',
        [creatorId]
      );
      return rows.map(row => new Ad(row));
    } catch (error) {
      console.error('Error finding ads by creator:', error);
      throw error;
    }
  }

  static async findByStatus(status) {
    try {
      const rows = await database.all(
        'SELECT * FROM ads WHERE status = ? ORDER BY created_at DESC',
        [status]
      );
      return rows.map(row => new Ad(row));
    } catch (error) {
      console.error('Error finding ads by status:', error);
      throw error;
    }
  }

  static async search(filters = {}) {
    try {
      let query = 'SELECT * FROM ads WHERE status = "published"';
      const params = [];

      if (filters.type) {
        query += ' AND type = ?';
        params.push(filters.type);
      }

      if (filters.search) {
        query += ' AND (title LIKE ? OR description LIKE ? OR tags LIKE ?)';
        const searchTerm = `%${filters.search}%`;
        params.push(searchTerm, searchTerm, searchTerm);
      }

      if (filters.district) {
        query += ' AND districts LIKE ?';
        params.push(`%${filters.district}%`);
      }

      if (filters.price_from) {
        query += ' AND (price_from >= ? OR price_from IS NULL)';
        params.push(filters.price_from);
      }

      if (filters.price_to) {
        query += ' AND (price_to <= ? OR price_to IS NULL)';
        params.push(filters.price_to);
      }

      query += ' ORDER BY created_at DESC';

      if (filters.limit) {
        query += ' LIMIT ?';
        params.push(filters.limit);
      }

      const rows = await database.all(query, params);
      return rows.map(row => new Ad(row));
    } catch (error) {
      console.error('Error searching ads:', error);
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
        `UPDATE ads SET ${fields.join(', ')} WHERE id = ?`,
        values
      );

      // Refresh the ad data
      const updated = await database.get('SELECT * FROM ads WHERE id = ?', [this.id]);
      Object.assign(this, updated);
      
      return this;
    } catch (error) {
      console.error('Error updating ad:', error);
      throw error;
    }
  }

  async incrementViews() {
    try {
      await database.run(
        'UPDATE ads SET views = views + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [this.id]
      );
      this.views += 1;
      return this;
    } catch (error) {
      console.error('Error incrementing ad views:', error);
      throw error;
    }
  }

  async incrementResponses() {
    try {
      await database.run(
        'UPDATE ads SET responses = responses + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [this.id]
      );
      this.responses += 1;
      return this;
    } catch (error) {
      console.error('Error incrementing ad responses:', error);
      throw error;
    }
  }

  async delete() {
    try {
      await database.run('DELETE FROM ads WHERE id = ?', [this.id]);
      return true;
    } catch (error) {
      console.error('Error deleting ad:', error);
      throw error;
    }
  }

  toJSON() {
    return {
      id: this.id,
      creator_id: this.creator_id,
      title: this.title,
      description: this.description,
      type: this.type,
      status: this.status,
      price_from: this.price_from,
      price_to: this.price_to,
      tags: this.tags,
      districts: this.districts,
      views: this.views,
      responses: this.responses,
      created_at: this.created_at,
      updated_at: this.updated_at
    };
  }
}

module.exports = Ad;