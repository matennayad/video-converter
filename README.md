# ממיר וידאו בענן

ממיר סרטונים מגוגל דרייב לקובץ **H.264 קל** (ברירת מחדל 480p), שכל טלפון מנגן בלי קרטועים.
ההמרה רצה בחינם ב-GitHub Actions, והקובץ החדש חוזר לאותה תיקייה בדרייב עם הסיומת `_קל.mp4`.

## איך זה עובד
1. תוסף לגוגל דרייב (`apps-script/`): מסמנים סרטון בדרייב ולוחצים על 🎬 בסרגל הצד ← "המר ל-H.264".
2. התוסף שולח משימה ל-GitHub, עם הרשאה זמנית לקובץ הזה בלבד.
3. [`convert.yml`](.github/workflows/convert.yml) מוריד את הסרטון, ממיר אותו עם ffmpeg ומעלה את התוצאה לדרייב.

## התקנה (פעם אחת)

### 1. מפתח גישה ל-GitHub
[ליצירת מפתח](https://github.com/settings/personal-access-tokens/new):
- **Repository access:** Only select repositories ← `video-converter`
- **Permissions ← Repository:** Actions = `Read-only`, Contents = `Read and write`

### 2. התוסף בדרייב
1. פרויקט חדש: <https://script.new>
2. ⚙️ הגדרות הפרויקט ← סמנו "הצגת קובץ המניפסט appsscript.json בעורך"
3. הדביקו את [`Code.gs`](apps-script/Code.gs) ואת [`appsscript.json`](apps-script/appsscript.json)
4. ⚙️ מאפייני סקריפט: `GITHUB_TOKEN` = המפתח, `GITHUB_REPO` = `matennayad/video-converter`
5. לפריסה ← בדיקת הפריסות ← להתקין ← סיום

## שימוש
בדרייב: מסמנים סרטונים ← 🎬 בסרגל הצד ← **המר ל-H.264**.
אחרי בערך 20-40 דקות הקובץ החדש מופיע באותה תיקייה, או, אם הסרטון שותף איתך, בתיקייה "סרטונים מומרים" בדרייב שלך. מעקב: "המרות אחרונות" בתוסף, או בלשונית [Actions](../../actions).


## מהטלפון
הדף: https://matennayad.github.io/pb-direct/convert/ (המקור בתיקייה `web/`).
מדביקים קישור לסרטון מהדרייב, והדף משאיר ב-GitHub בקשה. האפס סקריפט (`pollRequests`) בודק כל דקה ומעביר את הבקשה להמרה.
הגדרה חד-פעמית באפס סקריפט: ⏰ טריגרים ← הוספת טריגר ← הפונקציה `pollRequests`, מבוסס זמן, טיימר דקות, כל דקה.
