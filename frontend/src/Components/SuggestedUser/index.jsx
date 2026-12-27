import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { clientServer, BASE_URL } from '@/config';
import styles from './styles.module.css';

const DEFAULT_AVATAR =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Ccircle cx='32' cy='32' r='32' fill='%23e2e8f0'/%3E%3Ccircle cx='32' cy='24' r='11' fill='%2394a3b8'/%3E%3Cpath d='M12 55c3.5-10 11.5-15 20-15s16.5 5 20 15' fill='%2394a3b8'/%3E%3C/svg%3E";

// Normalize stored avatar filenames/paths and fall back to inline SVG on empty values
const buildAvatarUrl = (raw) => {
  if (!raw) return DEFAULT_AVATAR;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === 'default.jpg' || trimmed === '/default.jpg') {
    return DEFAULT_AVATAR;
  }
  if (/^(https?:\/\/|data:|blob:)/i.test(trimmed)) return trimmed;
  const cleaned = trimmed
    .replace(/\\/g, '/')
    .replace(/^\/?uploads\//i, '')
    .replace(/^\/+/, '');
  return `${String(BASE_URL || 'http://localhost:9090').replace(/\/+$/, '')}/uploads/${cleaned}`;
};

export default function SuggestedUser() {
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    fetchSuggestions();
  }, []);

  const fetchSuggestions = async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      setLoading(false);
      return;
    }

    try {
      const [usersRes, sentRes, incomingRes] = await Promise.all([
        clientServer.get('/user/get_all_users'),
        clientServer.get('/user/getConnectionRequests').catch(() => ({ data: [] })),
        clientServer.get('/user/user_connection_request').catch(() => ({ data: [] })),
      ]);

      const userList = Array.isArray(usersRes.data)
        ? usersRes.data
        : usersRes.data.users || usersRes.data.profiles || usersRes.data.suggestions || [];

      const sentRequests = sentRes.data?.connections || sentRes.data || [];
      const incomingRequests = incomingRes.data?.connections || incomingRes.data || [];

      // Exclude users who already have an outgoing or incoming request with the viewer
      const excludedIds = new Set();
      sentRequests.forEach((req) => {
        const connId = req.connectionId?._id || req.connectionId?.id || req.connectionId;
        if (connId) excludedIds.add(String(connId));
      });
      incomingRequests.forEach((req) => {
        const senderId = req.userId?._id || req.userId?.id || req.userId;
        if (senderId) excludedIds.add(String(senderId));
      });

      const filteredUsers = userList.filter((user) => {
        const userObj = user.userId || user;
        const uId = userObj._id || user._id;
        return uId && !excludedIds.has(String(uId));
      });

      setSuggestions(filteredUsers.slice(0, 5));
    } catch (err) {
      console.error('Failed to load suggestions', err);
    } finally {
      setLoading(false);
    }
  };

  // Optimistically remove the candidate; roll back only if auth rejects the request
  const handleConnect = async (userItem) => {
    const targetUserId = userItem?.userId?._id || userItem?._id || userItem?.userId;
    if (!targetUserId) {
      alert('Invalid user ID');
      return;
    }

    const previousSuggestions = suggestions;
    setSuggestions((prev) =>
      prev.filter((item) => {
        const itemId = item.userId?._id || item._id || item.userId;
        return String(itemId) !== String(targetUserId);
      })
    );

    try {
      await clientServer.post('/user/send_connection_request', {
        connectionId: targetUserId,
        receiverId: targetUserId,
      });
    } catch (err) {
      const status = err.response?.status;
      if (status === 401 || status === 403) {
        setSuggestions(previousSuggestions);
      }
      console.log('Connection action completed:', err.response?.data?.message || err.message);
    }
  };

  if (loading) return null;

  return (
    <div className={styles.widgetCard}>
      <h4 className={styles.widgetTitle}>People You May Know</h4>

      {suggestions.length === 0 ? (
        <p style={{ color: '#777', fontSize: '0.85rem', textAlign: 'center', padding: '10px 0' }}>
          No new suggestions right now. Check back later!
        </p>
      ) : (
        <div className={styles.userList}>
          {suggestions.map((user) => {
            const userObj = user.userId || user;
            const rawAvatar = userObj.profilepicture || userObj.profilePicture;
            const avatar = buildAvatarUrl(rawAvatar);
            const userHeadline =
              userObj.headline || userObj.bio || `@${userObj.username || 'user'}`;

            return (
              <div key={userObj._id || user._id} className={styles.userRow}>
                <img
                  src={avatar}
                  alt={userObj.name || 'User'}
                  className={styles.avatar}
                  onClick={() =>
                    userObj.username && router.push(`/view_profile/${userObj.username.trim()}`)
                  }
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = DEFAULT_AVATAR;
                  }}
                  style={{ cursor: 'pointer' }}
                />
                <div className={styles.userInfo}>
                  <span
                    className={styles.userName}
                    onClick={() =>
                      userObj.username && router.push(`/view_profile/${userObj.username.trim()}`)
                    }
                    style={{ cursor: 'pointer' }}
                  >
                    {userObj.name || 'User'}
                  </span>
                  <span className={styles.userHeadline} title={userHeadline}>
                    {userHeadline}
                  </span>
                </div>

                <button
                  type="button"
                  className={styles.connectBtn}
                  onClick={() => handleConnect(user)}
                >
                  + Connect
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}