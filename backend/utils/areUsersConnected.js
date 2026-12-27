import mongoose from "mongoose";
import Profile from "../models/profile.model.js";
import ConnectionRequest from "../models/connections.model.js";

// Checks both profile connection lists and accepted requests so messaging guards stay consistent
export const areUsersConnected = async (userAId, userBId) => {
  if (!userAId || !userBId) return false;

  const idA = String(userAId);
  const idB = String(userBId);

  if (idA === idB) return false;
  if (!mongoose.isValidObjectId(idA) || !mongoose.isValidObjectId(idB)) {
    return false;
  }

  const [profileA, profileB] = await Promise.all([
    Profile.findOne({ userId: idA }).select("connections").lean(),
    Profile.findOne({ userId: idB }).select("connections").lean(),
  ]);

  const inAConnections = Array.isArray(profileA?.connections)
    ? profileA.connections.some((id) => String(id) === idB)
    : false;

  const inBConnections = Array.isArray(profileB?.connections)
    ? profileB.connections.some((id) => String(id) === idA)
    : false;

  if (inAConnections || inBConnections) {
    return true;
  }

  // Fallback for legacy/partial records where ConnectionRequest is accepted before profile sync
  if (ConnectionRequest) {
    const acceptedReq = await ConnectionRequest.findOne({
      status_accepted: true,
      $or: [
        { userId: idA, connectionId: idB },
        { userId: idB, connectionId: idA },
      ],
    }).lean();

    if (acceptedReq) {
      return true;
    }
  }

  return false;
};