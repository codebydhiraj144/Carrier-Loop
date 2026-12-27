import mongoose from "mongoose";

const CommentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "post",
      required: true,
    },
    body: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },
    comment: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
  },
  { timestamps: true }
);

CommentSchema.index({ postId: 1, createdAt: -1 });

const Comment =
  mongoose.models.Comment || mongoose.model("comment", CommentSchema);

export default Comment;