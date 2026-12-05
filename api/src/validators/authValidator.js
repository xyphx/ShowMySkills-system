const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_PUBLIC_ROLES = ['student', 'company', 'college'];

export const validateLogin = (req, res, next) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({
      success: false,
      message: 'Email and password are required',
    });
  }

  if (!EMAIL_REGEX.test(String(email).trim())) {
    return res.status(400).json({
      success: false,
      message: 'Invalid email address format',
    });
  }

  next();
};

export const validateRegister = (req, res, next) => {
  const {
    name,
    companyName,
    collegeName,
    fullName,
    email,
    phone,
    password,
    role = 'student',
    authProvider = 'local',
    verificationToken,
  } = req.body;

  const normalizedRole = String(role || 'student').trim().toLowerCase();
  if (normalizedRole === 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Public admin registration is not allowed. Please submit an admin access application.',
    });
  }
  if (!ALLOWED_PUBLIC_ROLES.includes(normalizedRole)) {
    return res.status(400).json({
      success: false,
      message: 'Unsupported account role for registration',
    });
  }

  const resolvedName = String(name || companyName || collegeName || fullName || '').trim();

  if (!resolvedName) {
    return res.status(400).json({
      success: false,
      message: 'Name or company/institution name is required',
    });
  }

  if (!email || !EMAIL_REGEX.test(String(email).trim())) {
    return res.status(400).json({
      success: false,
      message: 'A valid email address is required',
    });
  }

  const trimmedPhone = phone !== undefined && phone !== null ? String(phone).trim() : '';
  if (normalizedRole !== 'student' && !trimmedPhone) {
    return res.status(400).json({
      success: false,
      message: 'Phone number is required',
    });
  }
  if (trimmedPhone) {
    const compactPhone = trimmedPhone.replace(/[\s()-]/g, '');
    if (!/^\+?\d{6,15}$/.test(compactPhone)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid phone number',
      });
    }
  }

  const normalizedProvider = String(authProvider || 'local').trim().toLowerCase();
  if (!['local', 'google'].includes(normalizedProvider)) {
    return res.status(400).json({
      success: false,
      message: 'Unsupported authentication provider',
    });
  }

  if (normalizedProvider === 'google') {
    if (!verificationToken || !String(verificationToken).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Email verification is required to complete Google sign-up',
      });
    }
  } else if (!password || String(password).length < 6) {
    return res.status(400).json({
      success: false,
      message: 'Password must be at least 6 characters long',
    });
  }

  next();
};