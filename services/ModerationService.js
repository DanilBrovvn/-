const Ad = require('../models/Ad');
const User = require('../models/User');

class ModerationService {
  constructor(bot) {
    this.bot = bot;
    this.adminGroupId = process.env.ADMIN_GROUP_ID;
    this.publishChannelId = process.env.PUBLISH_CHANNEL_ID;
  }

  async submitForModeration(ad) {
    try {
      if (!this.adminGroupId) {
        console.warn('ADMIN_GROUP_ID not configured, auto-approving ad');
        return await this.approveAd(ad.id);
      }

      const creator = await User.findByTelegramId(ad.creator_id);
      const moderationText = `🔍 *Новое объявление на модерации*

📋 *ID:* ${ad.id}
👤 *Автор:* ${creator?.first_name || 'Неизвестно'} (@${creator?.username || 'нет'})
🏷 *Тип:* ${ad.type === 'service_offer' ? 'Предложение услуги' : 'Запрос задачи'}
📝 *Заголовок:* ${ad.title}

*Описание:*
${ad.description}

💰 *Цена:* ${ad.price_from ? `от ${ad.price_from}₽` : 'Не указана'}${ad.price_to ? ` до ${ad.price_to}₽` : ''}
🏘 *Районы:* ${ad.districts || 'Не указаны'}
🏷 *Теги:* ${ad.tags || 'Нет'}

⏰ *Создано:* ${new Date(ad.created_at).toLocaleString('ru-RU')}`;

      await this.bot.telegram.sendMessage(this.adminGroupId, moderationText, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [
              { text: '✅ Одобрить', callback_data: `approve_ad_${ad.id}` },
              { text: '❌ Отклонить', callback_data: `reject_ad_${ad.id}` }
            ],
            [
              { text: '📝 Запросить правки', callback_data: `edit_ad_${ad.id}` }
            ]
          ]
        }
      });

      return true;
    } catch (error) {
      console.error('Error submitting ad for moderation:', error);
      throw error;
    }
  }

  async approveAd(adId, moderatorId = null) {
    try {
      const ad = await Ad.findById(adId);
      if (!ad) {
        throw new Error('Ad not found');
      }

      await ad.update({ status: 'published' });

      // Notify the creator
      const creator = await User.findByTelegramId(ad.creator_id);
      if (creator) {
        await this.bot.telegram.sendMessage(creator.telegram_user_id, 
          `✅ *Ваше объявление одобрено!*

📝 *"${ad.title}"*

Объявление опубликовано и теперь видно всем пользователям. Вы получите уведомления о новых откликах.`, {
          parse_mode: 'Markdown'
        });
      }

      // Publish to channel if configured
      if (this.publishChannelId) {
        await this.publishToChannel(ad);
      }

      // Notify admin group
      if (this.adminGroupId && moderatorId) {
        await this.bot.telegram.sendMessage(this.adminGroupId,
          `✅ Объявление #${adId} одобрено модератором`
        );
      }

      return ad;
    } catch (error) {
      console.error('Error approving ad:', error);
      throw error;
    }
  }

  async rejectAd(adId, reason = null, moderatorId = null) {
    try {
      const ad = await Ad.findById(adId);
      if (!ad) {
        throw new Error('Ad not found');
      }

      await ad.update({ status: 'rejected' });

      // Notify the creator
      const creator = await User.findByTelegramId(ad.creator_id);
      if (creator) {
        let message = `❌ *Ваше объявление отклонено*

📝 *"${ad.title}"*`;

        if (reason) {
          message += `\n\n*Причина:* ${reason}`;
        }

        message += `\n\nВы можете создать новое объявление, учтя замечания модератора.`;

        await this.bot.telegram.sendMessage(creator.telegram_user_id, message, {
          parse_mode: 'Markdown'
        });
      }

      // Notify admin group
      if (this.adminGroupId && moderatorId) {
        await this.bot.telegram.sendMessage(this.adminGroupId,
          `❌ Объявление #${adId} отклонено модератором${reason ? `\nПричина: ${reason}` : ''}`
        );
      }

      return ad;
    } catch (error) {
      console.error('Error rejecting ad:', error);
      throw error;
    }
  }

  async publishToChannel(ad) {
    try {
      if (!this.publishChannelId) {
        console.warn('PUBLISH_CHANNEL_ID not configured');
        return;
      }

      const creator = await User.findByTelegramId(ad.creator_id);
      const typeEmoji = ad.type === 'service_offer' ? '🔧' : '📋';
      const verifiedBadge = creator?.verified ? '✅' : '';

      const channelText = `${typeEmoji} *${ad.title}* ${verifiedBadge}

${ad.description}

💰 *Цена:* ${ad.price_from ? `от ${ad.price_from}₽` : 'Договорная'}${ad.price_to ? ` до ${ad.price_to}₽` : ''}
🏘 *Районы:* ${ad.districts || 'Все районы'}

👤 *Исполнитель:* ${creator?.first_name || 'Аноним'}
⭐️ *Рейтинг:* ${creator?.rating || 'Новичок'}

#объявление #id${ad.id}`;

      await this.bot.telegram.sendMessage(this.publishChannelId, channelText, {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '💬 Связаться', url: `https://t.me/${this.bot.botInfo.username}?start=contact_${ad.id}` }]
          ]
        }
      });

      return true;
    } catch (error) {
      console.error('Error publishing to channel:', error);
      throw error;
    }
  }

  async getPendingAds() {
    try {
      return await Ad.findByStatus('pending');
    } catch (error) {
      console.error('Error getting pending ads:', error);
      throw error;
    }
  }

  async getAdStats() {
    try {
      const stats = {
        pending: (await Ad.findByStatus('pending')).length,
        published: (await Ad.findByStatus('published')).length,
        rejected: (await Ad.findByStatus('rejected')).length,
        total: 0
      };
      stats.total = stats.pending + stats.published + stats.rejected;
      return stats;
    } catch (error) {
      console.error('Error getting ad stats:', error);
      throw error;
    }
  }
}

module.exports = ModerationService;