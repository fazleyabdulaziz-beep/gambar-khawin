/**
 * WEDDING MOMENTS — Google Apps Script backend
 * Setup:
 * 1. Create a Google Sheet and copy its ID into SPREADSHEET_ID.
 * 2. Create a Drive folder and copy its ID into DRIVE_FOLDER_ID.
 * 3. Deploy as Web app: Execute as Me; access Anyone.
 *
 * Uploaded files are stored in Drive. Metadata is stored in the sheet.
 * Anyone with the gallery link can view/download uploaded memories.
 */
const SPREADSHEET_ID = "PASTE_GOOGLE_SHEET_ID_HERE";
const DRIVE_FOLDER_ID = "PASTE_GOOGLE_DRIVE_FOLDER_ID_HERE";
const SHEET_NAME = "Memories";
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_FILES_NOTE = 12; // Frontend limit; backend accepts one file per request.

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || "gallery";
  if (action === "gallery") return json_({ success: true, items: getGallery_() });
  return json_({ success: false, error: "Unknown action" });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (body.action !== "upload") return json_({ success: false, error: "Unknown action" });
    return json_({ success: true, item: saveUpload_(body) });
  } catch (err) {
    return json_({ success: false, error: err.message || "Unexpected server error" });
  }
}

function saveUpload_(body) {
  if (SPREADSHEET_ID.indexOf("PASTE_") === 0 || DRIVE_FOLDER_ID.indexOf("PASTE_") === 0) {
    throw new Error("Apps Script setup is incomplete. Add your Sheet ID and Drive folder ID in Code.gs.");
  }
  if (!body.data || !body.fileName || !body.mimeType) throw new Error("Missing file data.");
  const mime = String(body.mimeType);
  if (!/^(image|video)\//i.test(mime)) throw new Error("Only photos and videos are accepted.");
  const bytes = Utilities.base64Decode(body.data);
  if (bytes.length > MAX_FILE_BYTES) throw new Error("File is larger than 15 MB.");
  const safeName = String(body.fileName).replace(/[\\\/:*?"<>|#%]/g, "_").slice(0, 120);
  const blob = Utilities.newBlob(bytes, mime, safeName);
  const folder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  const id = file.getId();
  const created = new Date();
  const item = {
    id: id,
    fileName: safeName,
    mimeType: mime,
    guestName: String(body.guestName || "").trim().slice(0, 50),
    createdAt: created.toISOString(),
    dateLabel: Utilities.formatDate(created, Session.getScriptTimeZone(), "dd MMM yyyy"),
    viewUrl: "https://drive.google.com/uc?export=view&id=" + id,
    thumbnailUrl: mime.indexOf("image/") === 0 ? "https://drive.google.com/thumbnail?id=" + id + "&sz=w1200" : "https://drive.google.com/uc?export=view&id=" + id,
    downloadUrl: "https://drive.google.com/uc?export=download&id=" + id
  };
  const sheet = getSheet_();
  sheet.appendRow([id, safeName, mime, item.guestName, created, item.viewUrl, item.thumbnailUrl, item.downloadUrl, "ACTIVE"]);
  return item;
}

function getGallery_() {
  const sheet = getSheet_();
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const items = [];
  for (let i = values.length - 1; i >= 1; i--) {
    const row = values[i];
    if (String(row[8] || "ACTIVE") !== "ACTIVE") continue;
    const id = String(row[0] || "");
    if (!id) continue;
    const mime = String(row[2] || "");
    const created = row[4] instanceof Date ? row[4] : new Date(row[4]);
    items.push({
      id: id,
      fileName: String(row[1] || ""),
      mimeType: mime,
      guestName: String(row[3] || ""),
      createdAt: isNaN(created.getTime()) ? "" : created.toISOString(),
      dateLabel: isNaN(created.getTime()) ? "" : Utilities.formatDate(created, Session.getScriptTimeZone(), "dd MMM yyyy"),
      viewUrl: String(row[5] || ("https://drive.google.com/uc?export=view&id=" + id)),
      thumbnailUrl: String(row[6] || ("https://drive.google.com/thumbnail?id=" + id + "&sz=w1200")),
      downloadUrl: String(row[7] || ("https://drive.google.com/uc?export=download&id=" + id))
    });
  }
  return items;
}

function getSheet_() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(["fileId", "fileName", "mimeType", "guestName", "createdAt", "viewUrl", "thumbnailUrl", "downloadUrl", "status"]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Optional admin helper: soft-hide a memory by its Drive file ID. */
function hideMemory(fileId) {
  const sheet = getSheet_();
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0]) === String(fileId)) {
      sheet.getRange(i + 1, 9).setValue("HIDDEN");
      return "Hidden: " + fileId;
    }
  }
  throw new Error("Memory not found.");
}

/** Optional admin helper: restore a hidden memory. */
function restoreMemory(fileId) {
  const sheet = getSheet_();
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0]) === String(fileId)) {
      sheet.getRange(i + 1, 9).setValue("ACTIVE");
      return "Restored: " + fileId;
    }
  }
  throw new Error("Memory not found.");
}
