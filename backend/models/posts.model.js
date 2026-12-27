import mongoose from "mongoose";

const PostSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    body: {
      type: String,
      default: "",
      trim: true,
    },
    likes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    media: {
      type: String,
      default: "",
    },
    mediaList: {
      type: [String],
      default: [],
    },
    active: {
      type: Boolean,
      default: true,
    },
    filetype: {
      type: String,
      default: "",
    },
    editedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

PostSchema.index({ createdAt: -1 });
PostSchema.index({ userId: 1, createdAt: -1 });

PostSchema.virtual("comments", {
  ref: "comment",
  localField: "_id",
  foreignField: "postId",
  count: true,
});

const post = mongoose.models.post || mongoose.model("post", PostSchema);

export default post;