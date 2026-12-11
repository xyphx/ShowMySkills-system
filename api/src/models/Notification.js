import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
    },
    desc: {
      type: String,
      required: true,
    },
    time: {
      type: String,
      default: 'Just now',
    },
    unread: {
      type: Boolean,
      default: true,
    },
    type: {
      type: String,
      enum: [
        'application',
        'message',
        'verification',
        'profile_view',
        'system',
        'support_reply',
      ],
      default: 'system',
    },
    link: {
      type: String,
      default: '',
    },
    editKey: String,
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ user: 1, editKey: 1 }, {
  unique: true,
  partialFilterExpression: { editKey: { $exists: true } },
});

export const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
export default Notification;
