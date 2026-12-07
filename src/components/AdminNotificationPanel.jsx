import React, { useState } from 'react';
import { Send, AlertTriangle, Tornado, Cloud, Zap, CheckCircle, XCircle } from 'lucide-react';
import { NOTIFY_URL, authHeader } from '../utils/adminSession';
import { fetchBuffered } from '../utils/fetchTimeout';

// auth: the server's session (or, from a worker not yet updated, the password); the server checks it on every send.
export default function AdminNotificationPanel({ auth, onSignedOut }) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);


  // Starting points only: every [bracketed] blank must be filled in before sending.
  const quickTemplates = [
    {
      icon: <AlertTriangle className="w-5 h-5" />,
      label: 'Severe Weather',
      title: 'Severe Thunderstorm Warning',
      message: '[Area]: Severe Thunderstorm Warning until [time]. Details at weather.gov.',
      color: 'bg-red-500'
    },
    {
      icon: <Tornado className="w-5 h-5" />,
      label: 'Tornado',
      title: 'Tornado Warning',
      message: '[Area]: Tornado Warning until [time]. Take shelter now in an interior room on the lowest floor.',
      color: 'bg-purple-500'
    },
    {
      icon: <Cloud className="w-5 h-5" />,
      label: 'Daily Forecast',
      title: "Today's weather",
      message: '[Forecast from the NWS for your area]',
      color: 'bg-blue-500'
    },
    {
      icon: <Zap className="w-5 h-5" />,
      label: 'Special Event',
      title: '[Event]',
      message: '[What is happening, where and when]',
      color: 'bg-yellow-500'
    }
  ];

  // resend: the server refuses the exact same notification within 15 minutes (a double tap, or two
  // admins at once) unless it's sent again on purpose.
  const handleSendNotification = async (resend = false) => {
    if (!title || !message) {
      setResult({ success: false, message: 'Title and message are required' });
      return;
    }
    if (/\[[^\]]*\]/.test(title + message)) {
      setResult({ success: false, message: 'Fill in the [bracketed] parts first.' });
      return;
    }

    if (!auth) {
      setResult({ success: false, message: 'Not signed in' });
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      // 30 s, answer included. Sending to every subscriber can take a while; if it times out it may still
      // have gone out, and sending again is safe: the server refuses a duplicate and says when it went.
      const response = await fetchBuffered(`${NOTIFY_URL}/send-notification`, {
        timeout: 30000,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': authHeader(auth),
        },
        body: JSON.stringify({
          title,
          message,
          url: url || 'https://theweatherspectrum.com',
          ...(resend === true ? { resend: true } : {}),
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        setResult({ 
          success: true, 
          message: `Notification sent to ${data.recipients || 'all'} subscribers!` 
        });
        // Clear form after success
        setTimeout(() => {
          setTitle('');
          setMessage('');
          setUrl('');
          setResult(null);
        }, 3000);
      } else {
        if (response.status === 401) {
          setResult({ success: false, message: auth.legacy ? 'Wrong password. Sign in again.' : 'Your session has ended. Sign in again.' });
          setTimeout(() => onSignedOut?.(), 2000);
        } else if (response.status === 409 && data.duplicate) {
          // Already sent (or being sent): say when, and offer to send it again only if it went out.
          setResult({ success: false, message: data.error || 'This notification was already sent.', resendable: !!data.sentAt });
        } else {
          setResult({ success: false, message: data.error || 'Failed to send notification' });
        }
      }
    } catch (error) {
      setResult({
        success: false,
        message: error.code === 'TIMEOUT'
          ? 'No answer from the notification server within 30 s. It may still have gone out: send again and it will say so if it did.'
          : error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const useTemplate = (template) => {
    setTitle(template.title);
    setMessage(template.message);
  };

  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="bg-white rounded-3xl shadow-2xl border border-gray-200 overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-orange-600 to-amber-600 px-8 py-6">
          <h2 className="text-3xl font-bold text-white flex items-center gap-3">
            <Send className="w-8 h-8" />
            Send Weather Alert
          </h2>
          <p className="text-orange-100 mt-2">
            Send push notifications to all subscribed users
          </p>
        </div>

        {/* Quick Templates */}
        <div className="p-8 bg-gray-50 border-b border-gray-200">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">QUICK TEMPLATES</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {quickTemplates.map((template, idx) => (
              <button
                key={idx}
                onClick={() => useTemplate(template)}
                className={`${template.color} text-white p-4 rounded-xl hover:opacity-90 transition-all flex flex-col items-center gap-2 text-sm font-medium`}
              >
                {template.icon}
                {template.label}
              </button>
            ))}
          </div>
        </div>

        {/* Form */}
        <div className="p-8 space-y-6">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              Notification Title *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Tornado Warning"
              className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:border-transparent"
              maxLength={100}
            />
            <p className="text-xs text-gray-500 mt-1">{title.length}/100 characters</p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              Message *
            </label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="e.g., Severe thunderstorm warning issued for your area..."
              rows={4}
              className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:border-transparent"
              maxLength={200}
            />
            <p className="text-xs text-gray-500 mt-1">{message.length}/200 characters</p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              Link URL (optional)
            </label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://theweatherspectrum.com/alerts"
              className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:border-transparent"
            />
          </div>

          {/* Result Message */}
          {result && (
            <div className={`flex items-center gap-3 p-4 rounded-xl ${
              result.success 
                ? 'bg-green-50 text-green-800 border border-green-200' 
                : 'bg-red-50 text-red-800 border border-red-200'
            }`}>
              {result.success ? (
                <CheckCircle className="w-5 h-5 flex-shrink-0" />
              ) : (
                <XCircle className="w-5 h-5 flex-shrink-0" />
              )}
              <p className="font-medium">{result.message}</p>
              {result.resendable && (
                <button
                  type="button"
                  onClick={() => handleSendNotification(true)}
                  disabled={loading}
                  className="ml-auto shrink-0 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50"
                >
                  Send again anyway
                </button>
              )}
            </div>
          )}

          {/* Send Button */}
          <button
            onClick={() => handleSendNotification()}
            disabled={loading || !title || !message}
            className="w-full bg-gradient-to-r from-orange-600 to-amber-600 text-white px-8 py-4 rounded-xl font-bold text-lg shadow-lg hover:shadow-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3"
          >
            {loading ? (
              <>
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Sending...
              </>
            ) : (
              <>
                <Send className="w-5 h-5" />
                Send to All Subscribers
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}