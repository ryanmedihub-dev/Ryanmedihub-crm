'use client';

import { useState } from 'react';
import { signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';

export default function ChangePasswordForm() {
  const router = useRouter();
  const [formData, setFormData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
    setError('');
    setSuccess('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.message || 'Failed to change password');
        setLoading(false);
        return;
      }

      setSuccess(data.message);

      setFormData({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });

      setTimeout(async () => {
        await signOut({ redirect: false });
        router.push('/login');
        router.refresh();
      }, 3000);

    } catch (error) {
      console.error('Change password error:', error);
      setError('An unexpected error occurred');
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto p-6 bg-white rounded-lg shadow">
      <h2 className="text-xl font-semibold tracking-tight mb-6">Change Password</h2>

      <div className="mb-4 p-4 bg-yellow-50 border border-yellow-200 rounded">
        <p className="text-sm text-yellow-800">
          ⚠️ <strong>Important:</strong> Changing your password will log you out from all devices.
          You&apos;ll need to log in again with your new password.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded">
            <p className="text-sm text-red-800">{error}</p>
          </div>
        )}

        {success && (
          <div className="p-4 bg-green-50 border border-green-200 rounded">
            <p className="text-sm text-green-800">{success}</p>
            <p className="text-xs text-green-700 mt-1">Logging out in 3 seconds...</p>
          </div>
        )}

        <div>
          <label htmlFor="currentPassword" className="block text-sm font-medium text-gray-700 mb-1">
            Current Password
          </label>
          <input
            type="password"
            id="currentPassword"
            name="currentPassword"
            required
            className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
            value={formData.currentPassword}
            onChange={handleChange}
            disabled={loading || success}
          />
        </div>

        <div>
          <label htmlFor="newPassword" className="block text-sm font-medium text-gray-700 mb-1">
            New Password
          </label>
          <input
            type="password"
            id="newPassword"
            name="newPassword"
            required
            minLength={6}
            className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
            value={formData.newPassword}
            onChange={handleChange}
            disabled={loading || success}
          />
          <p className="text-xs text-gray-500 mt-1">Minimum 6 characters</p>
        </div>

        <div>
          <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 mb-1">
            Confirm New Password
          </label>
          <input
            type="password"
            id="confirmPassword"
            name="confirmPassword"
            required
            minLength={6}
            className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
            value={formData.confirmPassword}
            onChange={handleChange}
            disabled={loading || success}
          />
        </div>

        <button
          type="submit"
          disabled={loading || success}
          className="w-full py-2 px-4 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? 'Changing Password...' : success ? 'Password Changed!' : 'Change Password'}
        </button>
      </form>
    </div>
  );
}