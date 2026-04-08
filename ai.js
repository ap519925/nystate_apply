const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');

/**
 * Extract text from a uploaded resume file (PDF or DOCX)
 */
async function extractTextFromFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error('File does not exist: ' + filePath);
  }

  const ext = path.extname(filePath).toLowerCase();

  try {
    if (ext === '.pdf') {
      const dataBuffer = fs.readFileSync(filePath);
      const data = await pdfParse(dataBuffer);
      return data.text;
    } else if (ext === '.docx') {
      const result = await mammoth.extractRawText({ path: filePath });
      return result.value;
    } else {
      // Just fallback to reading as text for other formats like .txt 
      return fs.readFileSync(filePath, 'utf8');
    }
  } catch (err) {
    throw new Error(`Failed to extract text from ${ext} file: ${err.message}`);
  }
}

/**
 * Generate a cover letter using Groq (Free fast Llama 3)
 */
async function generateCoverLetter(apiKey, jobDescription, resumeText, jobTitle, agency) {
  if (!apiKey) {
    throw new Error('API key is missing. Please configure it in Settings.');
  }

  const Groq = require('groq-sdk');
  const client = new Groq({ apiKey });

  const prompt = `You are an expert career coach writing a highly tailored cover letter for a job applicant.
Use the applicant's resume to highlight relevant skills and experiences.
Align the applicant's background to the job description and duties provided.

Target Job Title: ${jobTitle}
Agency/Employer: ${agency}

Job Description & Duties:
${jobDescription}

Applicant's Resume Context:
${resumeText}

Write a professional, concise, and compelling cover letter in plain text (no markdown, no bold asterisks, no placeholders unless absolutely necessary). Just the letter body plus a standard signoff. Keep it under 350 words. Do not make up fake experiences that are not in the resume. Connect their actual resume experience directly to the job needs.`;

  try {
    const response = await client.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 600,
    });
    const text = response.choices?.[0]?.message?.content;
    if (!text) throw new Error('Empty response from Groq');
    return text;
  } catch (err) {
    const detail = err.message || 'Unknown Groq error';
    throw new Error(`AI generation failed: ${detail}`);
  }
}

module.exports = {
  extractTextFromFile,
  generateCoverLetter
};
