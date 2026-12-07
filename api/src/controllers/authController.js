import { userService } from '../services/userService.js';
import {
  googleAuthService,
  GOOGLE_OAUTH_COOKIE_NAME,
} from '../services/googleAuthService.js';

export const authController = {
  login: async (req, res, next) => {
    try {
      const { email, password, role } = req.body;
      const user = await userService.authenticate(email, password, role);
      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  },

  sendOtp: async (req, res, next) => {
    try {
      const { email } = req.body;
      const result = await userService.sendSignupOtp(email);
      res.json(result);
    } catch (error) {
      next(error);
    }
  },

  verifyOtp: async (req, res, next) => {
    try {
      const { email, otp } = req.body;
      const result = await userService.verifySignupOtp(email, otp);
      res.json(result);
    } catch (error) {
      next(error);
    }
  },

  register: async (req, res, next) => {
    try {
      const newUser = await userService.createUser({
        ...req.body,
        collegeIdDocument: req.file ? req.file.path : null,
      });
      res.status(201).json({ success: true, data: newUser });
    } catch (error) {
      next(error);
    }
  },

  verifyEmail: async (req, res, next) => {
    try {
      const { email, otp } = req.body;
      const user = await userService.verifyEmailOtp(email, otp);
      res.json({
        success: true,
        message: 'Email verified successfully',
        data: user,
      });
    } catch (error) {
      next(error);
    }
  },

  forgotPassword: async (req, res, next) => {
    try {
      const { email } = req.body;
      const result = await userService.sendPasswordResetOtp(email);
      res.json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  verifyResetOtp: async (req, res, next) => {
    try {
      const { email, otp } = req.body;
      const result = await userService.verifyPasswordResetOtp(email, otp);
      res.json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  resetPassword: async (req, res, next) => {
    try {
      const { email, otp, newPassword } = req.body;
      const result = await userService.resetPassword(email, otp, newPassword);
      res.json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  getMe: async (req, res, next) => {
    try {
      const user = await userService.getUserById(req.user.id, { includeSessionCount: true });
      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  },

  updateMe: async (req, res, next) => {
    try {
      const updatedUser = await userService.updateProfile(req.user.id, req.body, {
        actorRole: req.user?.role,
      });
      res.json({
        success: true,
        message: 'Profile updated successfully',
        data: updatedUser,
      });
    } catch (error) {
      next(error);
    }
  },

  refresh: async (req, res, next) => {
    try {
      const refreshToken =
        req.body?.refreshToken ||
        req.headers['x-refresh-token'] ||
        (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')
          ? req.headers.authorization.slice(7)
          : null);

      const result = await userService.refreshAccessToken(refreshToken);
      res.json({
        success: true,
        message: 'Access token refreshed successfully',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  },

  logout: async (req, res, next) => {
    try {
      const refreshToken =
        req.body?.refreshToken || req.headers['x-refresh-token'];
      if (refreshToken) {
        await userService.revokeRefreshToken(refreshToken);
      }
      res.json({
        success: true,
        message: 'Logged out successfully',
      });
    } catch (error) {
      next(error);
    }
  },

  logoutAll: async (req, res, next) => {
    try {
      const currentRefreshToken =
        req.body?.currentRefreshToken || req.headers['x-refresh-token'] || null;
      const keepCurrent = Boolean(req.body?.keepCurrent && currentRefreshToken);
      const data = await userService.revokeAllSessions(req.user.id, {
        keepRefreshToken: keepCurrent ? currentRefreshToken : null,
      });
      res.json({
        success: true,
        message: keepCurrent
          ? 'All other active sessions have been signed out.'
          : 'All active sessions have been signed out.',
        data,
      });
    } catch (error) {
      next(error);
    }
  },

  googleStatus: (req, res) => {
    const status = googleAuthService.getConfigStatus();
    if (!status.configured) {
      return res.status(503).json({
        success: false,
        code: status.code,
        message: status.message,
        data: { configured: false },
      });
    }
    res.json({
      success: true,
      data: { configured: true },
    });
  },

  googleStart: (req, res, next) => {
    try {
      const { role, intent, origin } = req.query;
      const { authUrl, cookieToken } = googleAuthService.startOAuthFlow({
        role,
        intent,
        clientOrigin: origin,
      });

      const isSecure =
        process.env.NODE_ENV === 'production' ||
        req.secure ||
        req.headers['x-forwarded-proto'] === 'https';

      res.cookie(GOOGLE_OAUTH_COOKIE_NAME, cookieToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isSecure,
        path: '/api/auth/google',
        maxAge: 10 * 60 * 1000,
      });

      res.redirect(302, authUrl);
    } catch (error) {
      next(error);
    }
  },

  googleCallback: async (req, res, next) => {
    try {
      const isSecure =
        process.env.NODE_ENV === 'production' ||
        req.secure ||
        req.headers['x-forwarded-proto'] === 'https';

      res.clearCookie(GOOGLE_OAUTH_COOKIE_NAME, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isSecure,
        path: '/api/auth/google',
      });

      const { redirectUrl } = await googleAuthService.handleCallback({
        query: req.query,
        cookieHeader: req.headers.cookie || '',
      });

      res.redirect(302, redirectUrl);
    } catch (error) {
      next(error);
    }
  },

  googleExchange: async (req, res, next) => {
    try {
      const { code } = req.body || {};
      const userSession = await googleAuthService.exchangeHandoffCode(code);
      res.json({
        success: true,
        data: userSession,
      });
    } catch (error) {
      next(error);
    }
  },
};
