import { useState } from 'react';
import { setSetting } from '@/db/database';
import type { AppSettings, NotificationOptions } from '@/db/types';
import {
  getNotificationStatus,
  requestNotificationPermission,
  sendLocalNotification,
} from '@/lib/notifications';
import { showToast } from '@/lib/toast';

interface AiNotificationsSectionProps {
  settings: AppSettings;
}

export function AiNotificationsSection({ settings }: AiNotificationsSectionProps) {
  const [permStatus, setPermStatus] = useState(getNotificationStatus());

  const updateNotifications = async (patch: Partial<NotificationOptions>) => {
    await setSetting('notifications', { ...settings.notifications, ...patch });
  };

  const handleOsToggle = async () => {
    const next = !settings.notifications.osEnabled;
    if (next) {
      const status = await requestNotificationPermission();
      setPermStatus(status);
      if (status !== 'granted') {
        await updateNotifications({ osEnabled: false });
        showToast(
          status === 'unsupported' ? 'Add to Home Screen for iOS alerts' : 'Denied',
          'error',
        );
        return;
      }
    }
    await updateNotifications({ osEnabled: next });
  };

  return (
    <div className="set-card">
      <div className="set-head">
        <span className="set-title">Notifications</span>
        <div className="set-actions">
          <span className="badge">{permStatus}</span>
          <button
            type="button"
            className="ico-btn"
            aria-label="Test notification"
            onClick={async () => {
              const s = await requestNotificationPermission();
              setPermStatus(s);
              await sendLocalNotification(
                '家計簿',
                'Notifications active',
                'test',
                'info',
                s === 'granted',
              );
            }}
          >
            🔔
          </button>
        </div>
      </div>

      <div className="set-row">
        <span className="set-label">OS Alerts</span>
        <button
          type="button"
          className={`toggle${settings.notifications.osEnabled ? ' on' : ''}`}
          aria-label="OS Alerts"
          onClick={handleOsToggle}
        />
      </div>

      <div className="set-row">
        <span className="set-label">Limit Warning</span>
        <button
          type="button"
          className={`toggle${settings.notifications.limitWarning ? ' on' : ''}`}
          aria-label="Limit Warning"
          onClick={() =>
            updateNotifications({ limitWarning: !settings.notifications.limitWarning })
          }
        />
      </div>

      <div className="set-row">
        <span className="set-label">Limit Reached</span>
        <button
          type="button"
          className={`toggle${settings.notifications.limitReached ? ' on' : ''}`}
          aria-label="Limit Reached"
          onClick={() =>
            updateNotifications({ limitReached: !settings.notifications.limitReached })
          }
        />
      </div>

      <div className="set-row">
        <span className="set-label">Fixed Auto-Log</span>
        <button
          type="button"
          className={`toggle${settings.notifications.recurringAutoLog ? ' on' : ''}`}
          aria-label="Fixed Auto-Log"
          onClick={() =>
            updateNotifications({ recurringAutoLog: !settings.notifications.recurringAutoLog })
          }
        />
      </div>
    </div>
  );
}
