const database = require('../config/database');
const { v4: uuidv4 } = require('uuid');

class ChatSession {
  constructor(data) {
    this.id = data.id;
    this.session_id = data.session_id;
    this.ad_id = data.ad_id;
    this.client_id = data.client_id;
    this.requester_id = data.requester_id;
    this.status = data.status;
    this.started_at = data.started_at;
    this.ended_at = data.ended_at;
  }

  static async create(sessionData) {
    try {
      const sessionId = uuidv4();
      const result = await database.run(
        `INSERT INTO chat_sessions (session_id, ad_id, client_id, requester_id)
         VALUES (?, ?, ?, ?)`,
        [
          sessionId,
          sessionData.ad_id,
          sessionData.client_id,
          sessionData.requester_id
        ]
      );

      const session = await database.get('SELECT * FROM chat_sessions WHERE id = ?', [result.id]);
      return new ChatSession(session);
    } catch (error) {
      console.error('Error creating chat session:', error);
      throw error;
    }
  }

  static async findBySessionId(sessionId) {
    try {
      const row = await database.get('SELECT * FROM chat_sessions WHERE session_id = ?', [sessionId]);
      return row ? new ChatSession(row) : null;
    } catch (error) {
      console.error('Error finding chat session by session ID:', error);
      throw error;
    }
  }

  static async findActiveByUsers(clientId, requesterId) {
    try {
      const row = await database.get(
        `SELECT * FROM chat_sessions 
         WHERE (client_id = ? AND requester_id = ?) OR (client_id = ? AND requester_id = ?)
         AND status = 'active'
         ORDER BY started_at DESC
         LIMIT 1`,
        [clientId, requesterId, requesterId, clientId]
      );
      return row ? new ChatSession(row) : null;
    } catch (error) {
      console.error('Error finding active chat session by users:', error);
      throw error;
    }
  }

  static async findByUser(userId) {
    try {
      const rows = await database.all(
        `SELECT * FROM chat_sessions 
         WHERE client_id = ? OR requester_id = ?
         ORDER BY started_at DESC`,
        [userId, userId]
      );
      return rows.map(row => new ChatSession(row));
    } catch (error) {
      console.error('Error finding chat sessions by user:', error);
      throw error;
    }
  }

  async addMessage(senderId, messageText, messageType = 'text') {
    try {
      await database.run(
        `INSERT INTO chat_messages (session_id, sender_id, message_text, message_type)
         VALUES (?, ?, ?, ?)`,
        [this.session_id, senderId, messageText, messageType]
      );
      return true;
    } catch (error) {
      console.error('Error adding message to chat session:', error);
      throw error;
    }
  }

  async getMessages(limit = 50) {
    try {
      const rows = await database.all(
        `SELECT * FROM chat_messages 
         WHERE session_id = ?
         ORDER BY sent_at DESC
         LIMIT ?`,
        [this.session_id, limit]
      );
      return rows.reverse(); // Return in chronological order
    } catch (error) {
      console.error('Error getting chat messages:', error);
      throw error;
    }
  }

  async end() {
    try {
      await database.run(
        `UPDATE chat_sessions 
         SET status = 'ended', ended_at = CURRENT_TIMESTAMP 
         WHERE session_id = ?`,
        [this.session_id]
      );
      this.status = 'ended';
      this.ended_at = new Date().toISOString();
      return this;
    } catch (error) {
      console.error('Error ending chat session:', error);
      throw error;
    }
  }

  getOtherParticipant(userId) {
    return userId === this.client_id ? this.requester_id : this.client_id;
  }

  isParticipant(userId) {
    return userId === this.client_id || userId === this.requester_id;
  }

  toJSON() {
    return {
      id: this.id,
      session_id: this.session_id,
      ad_id: this.ad_id,
      client_id: this.client_id,
      requester_id: this.requester_id,
      status: this.status,
      started_at: this.started_at,
      ended_at: this.ended_at
    };
  }
}

module.exports = ChatSession;