# ממיר וידאו בענן

ממיר סרטונים מגוגל דרייב לקובץ **H.264 קל** (ברירת מחדל 480p), שכל טלפון מנגן בלי קרטועים.
ההמרה רצה בחינם ב-GitHub Actions, והקובץ החדש חוזר לאותה תיקייה בדרייב עם הסיומת `_קל.mp4`.

## איך זה עובד
1. דף אישי באפס סקריפט (`apps-script/`) מציג את הסרטונים מהדרייב.
2. מסמנים סרטונים ולוחצים "המר". הסקריפט שולח משימה ל-GitHub, עם הרשאה זמנית לקובץ הזה בלבד.
3. [`convert.yml`](.github/workflows/convert.yml) מוריד את הסרטון, ממיר אותו עם ffmpeg ומעלה את התוצאה לדרייב.

## התקנה (פעם אחת)

### 1. מפתח גישה ל-GitHub
[ליצירת מפתח](https://github.com/settings/personal-access-tokens/new):
- **Repository access:** Only select repositories ← `video-converter`
- **Permissions ← Repository:** Actions = `Read-only`, Contents = `Read and write`
- לחץ **Generate token** והעתק את המפתח

### 2. האפס סקריפט
1. פתח פרויקט חדש: <https://script.new>
2. הדבק את [`Code.gs`](apps-script/Code.gs) במקום התוכן של `Code.gs`
3. הוסף קובץ HTML בשם `Index` והדבק בו את [`Index.html`](apps-script/Index.html)
4. ⚙️ הגדרות הפרויקט ← מאפייני סקריפט:
   - `GITHUB_TOKEN` = המפתח מסעיף 1
   - `GITHUB_REPO` = `matennayad/video-converter`
5. פריסה ← פריסה חדשה ← ⚙️ אפליקציית אינטרנט. הפעלה בתור: אני. גישה: רק אני ← פריסה ← אישור הרשאות
   (באזהרה "האפליקציה לא אומתה": Advanced ← Go to ← Allow)
6. שמור את הכתובת שמתקבלת במועדפים

## שימוש
פותחים את הכתובת, מסמנים סרטונים ולוחצים **המר את המסומנים**. אפשר לסגור את הדף.
אחרי בערך 20-40 דקות הקובץ החדש מופיע בדרייב. מעקב: בתחתית הדף, או בלשונית [Actions](../../actions).
