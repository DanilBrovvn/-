const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const Payment = require('../models/Payment');
const User = require('../models/User');

class PaymentService {
  constructor() {
    this.stripe = stripe;
  }

  async createPaymentIntent(userId, adId, amount, currency = 'rub') {
    try {
      const user = await User.findByTelegramId(userId);
      if (!user) {
        throw new Error('User not found');
      }

      // Create Stripe payment intent
      const paymentIntent = await this.stripe.paymentIntents.create({
        amount: Math.round(amount * 100), // Convert to kopecks/cents
        currency: currency.toLowerCase(),
        metadata: {
          user_id: user.id,
          ad_id: adId,
          telegram_user_id: userId
        }
      });

      // Save payment record
      const payment = await Payment.create({
        user_id: user.id,
        ad_id: adId,
        amount: amount,
        currency: currency.toUpperCase(),
        payment_provider: 'stripe',
        payment_id: paymentIntent.id
      });

      return {
        payment,
        client_secret: paymentIntent.client_secret,
        payment_intent_id: paymentIntent.id
      };
    } catch (error) {
      console.error('Error creating payment intent:', error);
      throw error;
    }
  }

  async confirmPayment(paymentIntentId) {
    try {
      const paymentIntent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
      const payment = await Payment.findByPaymentId(paymentIntentId);

      if (!payment) {
        throw new Error('Payment record not found');
      }

      if (paymentIntent.status === 'succeeded') {
        await payment.update({ status: 'completed' });
        
        // Update user balance (for future features)
        const user = await User.findByTelegramId(payment.user_id);
        if (user) {
          await user.updateBalance(-payment.amount);
        }

        return { success: true, payment };
      } else {
        await payment.update({ status: 'failed' });
        return { success: false, payment };
      }
    } catch (error) {
      console.error('Error confirming payment:', error);
      throw error;
    }
  }

  async refundPayment(paymentId, amount = null) {
    try {
      const payment = await Payment.findById(paymentId);
      if (!payment) {
        throw new Error('Payment not found');
      }

      const refundAmount = amount ? Math.round(amount * 100) : undefined;
      
      const refund = await this.stripe.refunds.create({
        payment_intent: payment.payment_id,
        amount: refundAmount
      });

      if (refund.status === 'succeeded') {
        await payment.update({ status: 'refunded' });
        
        // Update user balance
        const user = await User.findByTelegramId(payment.user_id);
        if (user) {
          const refundedAmount = refund.amount / 100;
          await user.updateBalance(refundedAmount);
        }

        return { success: true, refund };
      }

      return { success: false, refund };
    } catch (error) {
      console.error('Error refunding payment:', error);
      throw error;
    }
  }

  async handleWebhook(event) {
    try {
      switch (event.type) {
        case 'payment_intent.succeeded':
          await this.confirmPayment(event.data.object.id);
          break;
        case 'payment_intent.payment_failed':
          const payment = await Payment.findByPaymentId(event.data.object.id);
          if (payment) {
            await payment.update({ status: 'failed' });
          }
          break;
        default:
          console.log(`Unhandled event type: ${event.type}`);
      }
    } catch (error) {
      console.error('Error handling webhook:', error);
      throw error;
    }
  }

  formatPrice(amount, currency = 'RUB') {
    return new Intl.NumberFormat('ru-RU', {
      style: 'currency',
      currency: currency
    }).format(amount);
  }
}

module.exports = new PaymentService();