import mongoose from "mongoose";

const connectionRequestSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    connectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status_accepted: {
      type: Boolean,
      default: null,
    },
  },
  { timestamps: true }
);

// Speed up incoming/outgoing request lookups and chat connection syncing
connectionRequestSchema.index({ userId: 1, connectionId: 1 });
connectionRequestSchema.index({ connectionId: 1, status_accepted: 1 });
connectionRequestSchema.index({ userId: 1, status_accepted: 1 });

const ConnectionRequest =
  mongoose.models.ConnectionRequest ||
  mongoose.model("ConnectionRequest", connectionRequestSchema);

export default ConnectionRequest;