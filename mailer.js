/**
 * mailer.js
 * Sends job application emails using Gmail App Password via nodemailer.
 */

const nodemailer = require('nodemailer');
const path = require('path');

let transporter = null;

function createTransporter(user, password) {
  transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user,
      pass: password,
    },
  });
  return transporter;
}

/**
 * Send an application email.
 * @param {object} opts
 * @param {string} opts.from        - sender email
 * @param {string} opts.senderName  - sender display name
 * @param {string} opts.to          - recipient (job posting email)
 * @param {string} opts.subject     - email subject
 * @param {string} opts.body        - plain-text body
 * @param {string} opts.resumePath  - absolute path to resume file
 * @param {string} [opts.coverLetterPath] - optional path to cover letter
 */
async function sendApplication(opts) {
  if (!transporter) {
    throw new Error('Email transporter not configured. Set your Gmail credentials first.');
  }

  const attachments = [];

  if (opts.resumePath) {
    attachments.push({
      filename: path.basename(opts.resumePath),
      path: opts.resumePath,
    });
  }

  if (opts.coverLetterPath) {
    attachments.push({
      filename: path.basename(opts.coverLetterPath),
      path: opts.coverLetterPath,
    });
  }

  const mailOptions = {
    from: `"${opts.senderName}" <${opts.from}>`,
    to: opts.to,
    subject: opts.subject,
    text: opts.body,
    attachments,
  };

  const info = await transporter.sendMail(mailOptions);
  return info;
}

/**
 * Test the connection to verify credentials work.
 */
async function verifyConnection() {
  if (!transporter) throw new Error('No transporter configured.');
  return transporter.verify();
}

module.exports = { createTransporter, sendApplication, verifyConnection };
