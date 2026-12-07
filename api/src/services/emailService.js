const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';

function isProductionEnv() {
  return process.env.NODE_ENV === 'production';
}

function getBrevoApiKey() {
  const key = process.env.BREVO_API_KEY;
  return typeof key === 'string' && key.trim() ? key.trim() : null;
}

function isDevConsoleOtpDisabled() {
  const mode = process.env.DEV_OTP_MODE?.trim().toLowerCase();
  return mode === 'off' || mode === 'disabled' || mode === 'false';
}

function createEmailDeliveryError(
  message,
  { statusCode = 502, code = 'EMAIL_DELIVERY_FAILED' } = {}
) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  err.exposeMessage = true;
  return err;
}

/**
 * Dispatches an email through Brevo when configured, or falls back to
 * terminal logging in non-production environments when email delivery is unavailable.
 */
async function sendOrSimulateEmail({
  senderName,
  senderEmail,
  to,
  subject,
  textContent,
  devLog,
}) {
  const brevoApiKey = getBrevoApiKey();

  if (!brevoApiKey) {
    // Never simulate email delivery or log OTPs/secrets in production
    if (isProductionEnv() || isDevConsoleOtpDisabled()) {
      throw createEmailDeliveryError(
        'Email delivery service is not configured. Unable to send verification code.',
        { statusCode: 503, code: 'EMAIL_SERVICE_UNAVAILABLE' }
      );
    }

    devLog();
    return { success: true, simulated: true, deliveryMethod: 'console' };
  }

  let response;
  try {
    response = await fetch(BREVO_API_URL, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': brevoApiKey,
      },
      body: JSON.stringify({
        sender: {
          name: senderName,
          email: senderEmail,
        },
        to,
        subject,
        textContent,
      }),
    });
  } catch (networkError) {
    console.error('[EmailService] Email delivery request failed:', networkError.message);
    throw createEmailDeliveryError(
      'Unable to reach email delivery service. Please try again later.',
      { statusCode: 502, code: 'EMAIL_DELIVERY_FAILED' }
    );
  }

  if (!response.ok) {
    let errorData = '';
    try {
      errorData = await response.text();
    } catch {
      errorData = '';
    }

    if (isProductionEnv()) {
      console.error(`[EmailService] Brevo email failed with status ${response.status}`);
    } else {
      console.error(
        `[EmailService] Brevo email failed with status ${response.status}: ${errorData}`
      );
    }

    throw createEmailDeliveryError(
      'Failed to send verification email. Please try again later.',
      { statusCode: 502, code: 'EMAIL_DELIVERY_FAILED' }
    );
  }

  return response.json();
}

export const emailService = {
  sendVerificationOtp: async (email, otp) => {
    return sendOrSimulateEmail({
      senderName: process.env.BREVO_SENDER_NAME || 'ShowMySkills',
      senderEmail: process.env.BREVO_SENDER_EMAIL || 'admin@showmyskills.com',
      to: [{ email }],
      subject: 'ShowMySkills Email Verification',
      textContent: `Your ShowMySkills verification OTP is ${otp}. This OTP is valid for 10 minutes.`,
      devLog: () => {
        console.log(`[EmailService][DEV] Verification OTP for ${email}: ${otp}`);
      },
    });
  },

  sendOfficialAdminOtp: async (officialEmail, otp, applicantEmail) => {
    return sendOrSimulateEmail({
      senderName: process.env.BREVO_SENDER_NAME || 'ShowMySkills System',
      senderEmail: process.env.BREVO_SENDER_EMAIL || 'admin@showmyskills.com',
      to: [{ email: officialEmail }],
      subject: 'ShowMySkills Admin Access Request - Official Authorization Code',
      textContent: `An admin access application was initiated by applicant ${applicantEmail}.\n\nThe official authorization OTP code is: ${otp}\n\nThis OTP is valid for 10 minutes. If this application was not authorized, do not share this code.`,
      devLog: () => {
        console.log(
          `[EmailService][DEV] Official authorization OTP for applicant ${applicantEmail} (recipient ${officialEmail}): ${otp}`
        );
      },
    });
  },

  sendApplicationApprovedEmail: async (email, name) => {
    return sendOrSimulateEmail({
      senderName: process.env.BREVO_SENDER_NAME || 'ShowMySkills',
      senderEmail: process.env.BREVO_SENDER_EMAIL || 'admin@showmyskills.com',
      to: [{ email }],
      subject: 'Your ShowMySkills Admin Access Application has been Approved',
      textContent: `Hello ${name},\n\nYour application for ShowMySkills Administrator access has been reviewed and approved by a core administrator. Your account has been activated, and your submitted photo has been set as your public admin profile icon with your consent.\n\nYou may now log in to the admin portal.`,
      devLog: () => {
        console.log(`[EmailService][DEV] Admin approval confirmation simulated for: ${email}`);
      },
    });
  },
};