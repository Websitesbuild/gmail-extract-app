const fs = require("fs");
const path = require("path");
const { google } = require("googleapis");
const { simpleParser } = require("mailparser");

// ================== AUTH ==================
const credentials = require("./credentials.json");

const { client_id, client_secret, redirect_uris } =
  credentials.installed || credentials.web;

const auth = new google.auth.OAuth2(
  client_id,
  client_secret,
  redirect_uris[0]
);

auth.setCredentials(require("./token.json"));

const gmail = google.gmail({ version: "v1", auth });

// ================== FOLDERS ==================
const EMAIL_DIR = path.join(__dirname, "payslip");
const PDF_DIR = path.join(__dirname, "all-payslip");

if (!fs.existsSync(EMAIL_DIR)) fs.mkdirSync(EMAIL_DIR);
if (!fs.existsSync(PDF_DIR)) fs.mkdirSync(PDF_DIR);

// ================== UTIL: CLEAN FILE NAME ==================
function sanitizeFileName(name) {
  return name
    .replace(/[<>:"/\\|?*]+/g, "") // remove invalid chars
    .replace(/\s+/g, " ")          // normalize spaces
    .trim()
    .slice(0, 100);               // limit length
}

// ================== MONTH MAP ==================
const monthMap = {
  january: "Jan",
  february: "Feb",
  march: "Mar",
  april: "Apr",
  may: "May",
  june: "Jun",
  july: "Jul",
  august: "Aug",
  september: "Sep",
  october: "Oct",
  november: "Nov",
  december: "Dec"
};

// ================== EXTRACT MONTH-YEAR ==================
function getMonthYear(subject) {
  if (!subject) return { label: "Unknown", year: "Unknown" };

  const lower = subject.toLowerCase();

  for (const month in monthMap) {
    if (lower.includes(month)) {
      const yearMatch = lower.match(/\b(20\d{2})\b/);
      const year = yearMatch ? yearMatch[0] : "Unknown";

      return {
        label: `${monthMap[month]}-${year}`,
        year
      };
    }
  }

  return { label: "Unknown", year: "Unknown" };
}

// ================== GET EMAILS ==================
async function getAllEmails() {
  let allMessages = [];
  let nextPageToken = null;

  do {
    const res = await gmail.users.messages.list({
      userId: "me",
      q: 'genpact',
      maxResults: 100,
      pageToken: nextPageToken || undefined
    });

    if (res.data.messages) {
      allMessages.push(...res.data.messages);
    }

    nextPageToken = res.data.nextPageToken;

  } while (nextPageToken);

  console.log(`📧 Total emails found: ${allMessages.length}`);
  return allMessages;
}

// ================== DOWNLOAD EMAIL (WITH SUBJECT NAME) ==================
async function downloadEmail(messageId) {
  // 🔹 Get metadata for subject
  const meta = await gmail.users.messages.get({
    userId: "me",
    id: messageId,
    format: "metadata",
    metadataHeaders: ["Subject"]
  });

  const subjectHeader = meta.data.payload.headers.find(
    h => h.name === "Subject"
  );

  const subject = subjectHeader ? subjectHeader.value : messageId;

  const cleanSubject = sanitizeFileName(subject);

  // 🔹 Get raw email
  const res = await gmail.users.messages.get({
    userId: "me",
    id: messageId,
    format: "raw"
  });

  const buffer = Buffer.from(res.data.raw, "base64");

  let filePath = path.join(EMAIL_DIR, `${cleanSubject}.eml`);
  let counter = 1;

  // Avoid overwrite
  while (fs.existsSync(filePath)) {
    filePath = path.join(
      EMAIL_DIR,
      `${cleanSubject}-${counter}.eml`
    );
    counter++;
  }

  fs.writeFileSync(filePath, buffer);

  console.log("📥 Saved email:", path.basename(filePath));

  return filePath;
}

// ================== EXTRACT PDF ==================
async function extractPDFfromEML(filePath) {
  const emlData = fs.readFileSync(filePath);
  const parsed = await simpleParser(emlData);

  const subject = parsed.subject || "";
  const { label, year } = getMonthYear(subject);

  if (!parsed.attachments || parsed.attachments.length === 0) {
    console.log("⚠️ No attachments in:", path.basename(filePath));
    return;
  }

  const yearFolder = path.join(PDF_DIR, year);

  if (!fs.existsSync(yearFolder)) {
    fs.mkdirSync(yearFolder);
  }

  for (const attachment of parsed.attachments) {
    const filename = attachment.filename || "file.pdf";

    if (filename.toLowerCase().endsWith(".pdf")) {
      const baseName = `Payslip-${label}.pdf`;

      let finalPath = path.join(yearFolder, baseName);
      let counter = 1;

      while (fs.existsSync(finalPath)) {
        finalPath = path.join(
          yearFolder,
          `Payslip-${label}-${counter}.pdf`
        );
        counter++;
      }

      fs.writeFileSync(finalPath, attachment.content);

      console.log("✅ Saved:", finalPath);
    }
  }
}

// ================== MAIN ==================
async function processEmails() {
  const messages = await getAllEmails();

  for (const msg of messages) {
    try {
      const emlPath = await downloadEmail(msg.id);
      await extractPDFfromEML(emlPath);
    } catch (err) {
      console.error("❌ Error:", msg.id, err.message);
    }
  }

  console.log("🎉 Done!");
}

// ================== RUN ==================
processEmails();