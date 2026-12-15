/*
==========================================================================
👋 שלום! ברוכים הבאים ל"מעתיק הקבצים המהיר" 👋

המסך הזה נראה מפחיד עם הרבה קוד באנגלית, אבל אל דאגה!
אתם לא צריכים לכתוב כלום.

כדי להתקין את הכלי הזה אצלכם בדרייב, בצעו את 4 השלבים הפשוטים האלה:

1️⃣ 'לחצו למעלה בצד (ימין או שמאל) על הכפתור הכחול שכתוב עליו: 'לפריסה

2️⃣ בתפריט הקטן שנפתח, לחצו על האפשרות השלישית: בדיקת הפריסות

3️⃣ ייפתח חלון באמצע המסך. לחצו על הכפתור למטה: להתקין

4️⃣ לסיום, לחצו על הכפתור: סיום

---
🎉 זהו! סיימתם כאן.
כעת כנסו לגוגל דרייב שלכם (Google Drive).
בצד שמאל של המסך, איפה שיש סמלים קטנים של יומן ועוד, תראו סמל חדש (קובץ שחור).
סמנו קובץ בדרייב, לחצו על הסמל החדש ותהנו!
==========================================================================
❌ נא לא לגעת בקוד שמופיע למטה כדי לא לקלקל ❌
*/


// מכאן מתחיל הקוד (לא לגעת):
const TARGET_FOLDER_NAME = 'יוצר עותקים';
const MAX_ZIP_SIZE = 50 * 1024 * 1024; // 50MB

function onHomepage(e) {
  return CardService.newCardBuilder()
    .addSection(CardService.newCardSection()
    .addWidget(CardService.newTextParagraph().setText("נא לבחור קובץ או תיקייה בדרייב.")))
    .build();
}

function onDriveItemsSelected(e) {
  var items = e.drive.selectedItems;
  var builder = CardService.newCardBuilder();

  builder.setHeader(CardService.newCardHeader()
    .setTitle("נבחרו " + items.length + " פריטים"));

  var section = CardService.newCardSection();

  // כפתור העתקה
  section.addWidget(CardService.newTextButton()
    .setText("📄 העתק לאחסון (בתיקייה יומית)")
    .setTextButtonStyle(CardService.TextButtonStyle.FILLED)
    .setBackgroundColor("#4285F4")
    .setOnClickAction(CardService.newAction().setFunctionName('processCopy')));

  // כפתור ZIP
  section.addWidget(CardService.newTextButton()
    .setText("📦 צור ZIP (בתיקייה יומית)")
    .setTextButtonStyle(CardService.TextButtonStyle.FILLED)
    .setBackgroundColor("#E37400")
    .setOnClickAction(CardService.newAction().setFunctionName('processZip')));

  builder.addSection(section);
  return builder.build();
}

function processCopy(e) {
  var items = e.drive.selectedItems;
  // שיפור: יצירת תיקייה עם תאריך
  var targetFolder = getTargetFolderWithDate();
  var createdFiles = [];
  var errors = [];

  items.forEach(function(item) {
    try {
      var file = getRealFile(item.id); // שיפור: טיפול בקיצורי דרך
      // שיפור: הוספת שעה לשם הקובץ למניעת כפילויות
      var timeString = Utilities.formatDate(new Date(), "Asia/Jerusalem", "HH-mm");
      var newName = file.getName().replace(/\.[^/.]+$/, "") + " (" + timeString + ")";

      var newFile = file.makeCopy(newName, targetFolder);
      createdFiles.push({ name: newFile.getName(), url: newFile.getUrl() });
    } catch (err) {
      errors.push(item.title);
    }
  });

  return createResultCard(createdFiles, errors, targetFolder, false);
}

function processZip(e) {
  var items = e.drive.selectedItems;
  var targetFolder = getTargetFolderWithDate();
  var blobs = [];
  var totalSize = 0;
  var fileNames = [];
  var errors = [];

  for (var i = 0; i < items.length; i++) {
    try {
      if (items[i].mimeType === "application/vnd.google-apps.folder") {
        return createNotification("שגיאה: לא ניתן לכווץ תיקיות.");
      }

      var file = getRealFile(items[i].id); // טיפול בקיצורי דרך
      totalSize += file.getSize();

      if (totalSize > MAX_ZIP_SIZE) {
        return createNotification("שגיאה: הקבצים גדולים מ-50MB.");
      }
      blobs.push(file.getBlob());
      fileNames.push(file.getName());
    } catch (err) {
      errors.push(items[i].title);
    }
  }

  if (blobs.length === 0) return createNotification("לא נבחרו קבצים תקינים.");

  var timeString = Utilities.formatDate(new Date(), "Asia/Jerusalem", "yyyy-MM-dd_HH-mm");
  var zipName = (blobs.length === 1 ? fileNames[0] : "Archive_" + timeString) + ".zip";

  try {
    var zipBlob = Utilities.zip(blobs, zipName);
    var newFile = targetFolder.createFile(zipBlob);
    var createdFiles = [{ name: newFile.getName(), url: newFile.getUrl() }];
    return createResultCard(createdFiles, errors, targetFolder, true);
  } catch (err) {
    return createNotification("שגיאה ביצירת ה-ZIP.");
  }
}

// --- פונקציות עזר משופרות ---

/**
 * מזהה אם זה קיצור דרך ומחזיר את הקובץ האמיתי
 */
function getRealFile(id) {
  var file = DriveApp.getFileById(id);
  // בדיקה אם זה קיצור דרך (MimeType)
  if (file.getMimeType() === "application/vnd.google-apps.shortcut") {
    var targetId = file.getTargetId();
    if (targetId) {
      return DriveApp.getFileById(targetId);
    }
  }
  return file;
}

/**
 * יוצר מבנה: תיקייה ראשית -> תיקיית תאריך (למשל: 2023-11-25)
 */
function getTargetFolderWithDate() {
  var mainFolder;
  var folders = DriveApp.getFoldersByName(TARGET_FOLDER_NAME);

  if (folders.hasNext()) {
    mainFolder = folders.next();
  } else {
    mainFolder = DriveApp.createFolder(TARGET_FOLDER_NAME);
  }

  var dateString = Utilities.formatDate(new Date(), "Asia/Jerusalem", "yyyy-MM-dd");
  var subFolders = mainFolder.getFoldersByName(dateString);

  if (subFolders.hasNext()) {
    return subFolders.next();
  } else {
    return mainFolder.createFolder(dateString);
  }
}

function createResultCard(files, errors, folder, isZip) {
  var builder = CardService.newCardBuilder();
  var section = CardService.newCardSection();

  var title = (errors.length > 0 && files.length === 0) ? "❌ נכשל" : "✅ הושלם!";
  builder.setHeader(CardService.newCardHeader().setTitle(title));

  if (errors.length > 0) {
    section.addWidget(CardService.newTextParagraph().setText("שגיאות: " + errors.join(", ")));
  }

  if (files.length > 0) {
    section.addWidget(CardService.newTextParagraph().setText(isZip ? "נוצר ZIP:" : "נוצרו עותקים:"));
    if (files.length === 1) {
      section.addWidget(CardService.newTextButton()
        .setText("👁️ פתח קובץ")
        .setTextButtonStyle(CardService.TextButtonStyle.FILLED)
        .setBackgroundColor("#4285F4")
        .setOpenLink(CardService.newOpenLink().setUrl(files[0].url).setOpenAs(CardService.OpenAs.FULL_SIZE)));
    } else {
      section.addWidget(CardService.newTextParagraph().setText("הקבצים ממתינים בתיקייה."));
    }
  }

  section.addWidget(CardService.newDivider());

  section.addWidget(CardService.newTextButton()
    .setText("📂 פתח תיקייה (" + folder.getName() + ")")
    .setOpenLink(CardService.newOpenLink().setUrl(folder.getUrl()).setOpenAs(CardService.OpenAs.FULL_SIZE)));

  // --- שיפור: כפתור חזרה להתחלה ---
  var navAction = CardService.newAction().setFunctionName('popToRoot');
  section.addWidget(CardService.newTextButton()
    .setText("🔄 בצע פעולה נוספת")
    .setOnClickAction(navAction));

  builder.addSection(section);
  return CardService.newActionResponseBuilder()
    .setNavigation(CardService.newNavigation().pushCard(builder.build()))
    .build();
}

/**
 * פונקציה לניקוי הניווט (חזרה להתחלה)
 */
function popToRoot() {
  return CardService.newActionResponseBuilder()
    .setNavigation(CardService.newNavigation().popToRoot())
    .build();
}

function createNotification(text) {
  return CardService.newActionResponseBuilder()
    .setNotification(CardService.newNotification().setText(text))
    .build();
}
