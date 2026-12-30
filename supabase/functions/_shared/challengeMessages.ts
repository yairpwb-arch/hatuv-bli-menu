// The fixed messages of the 5-day challenge. The text is the one the partners approved on 29.12.2026
// ("הודעות-הבוט-אישי.md", messages 1-17). Do not change a word without their approval.
// m = to a man, f = to a woman. WhatsApp bold is *one star*.

export type Gender = 'm' | 'f';
const g = (gender: Gender, m: string, f: string) => (gender === 'f' ? f : m);

const WEIGH_GUIDE = 'https://www.hatuv.com/shkila';

/** 1. The opening message, an hour after the group opens. On a Friday: "שבת שלום!" at the end. */
export function opening(gender: Gender, firstName: string, friday: boolean): string {
  const t = g(
    gender,
    `היי ${firstName} ברוך הבא לליווי 5 ימים שלנו!
אני אימרי ואני אלווה אותך ביחד עם שני היאירים בכל התהליך הזה תרגיש חופשי לשאול מה שעולה לך בראש אני כאן לענות לך ולעזור לך בכל דבר 🙌

בקצרה איך זה הולך להתבצע:
- בכל ערב אנחנו נשלח לך משימת הרגלים קצרה ופשוטה שתצטרך לבצע ביום למחרת
- בכל יום אנחנו רוצים שתעדכן אותנו בהרגלים שעשית (דיווחים על ארוחות או הליכה)
- כל שאלה או משהו לא מובן מוזמן ורצוי לשאול אנחנו פה בסוף כדי לעזור לך!! אז אל תתבייש
- בסוף הליווי נעשה איתך שיחת ייעוץ להמשך וניתן לך טיפים ודברים שאנחנו חושבים שאתה צריך לשפר

בסוף המטרה שלנו בליווי הזה היא להוכיח לך שלא צריך תפריט נוקשה, לוותר על בילויים עם המשפחה או על מאכלים שבא לך כדי להתחיל לראות ולהרגיש שינוי על הגוף

אז יאאלה תבוא בראש טוב מתחילים בראשון הקרוב!
תסמן לנו 👍 שקראת והכל ברור`,
    `היי ${firstName} ברוכה הבאה לליווי 5 ימים שלנו!
אני אימרי ואני אלווה אותך ביחד עם שני היאירים בכל התהליך הזה תרגישי חופשי לשאול מה שעולה לך בראש אני כאן לענות לך ולעזור לך בכל דבר 🙌

בקצרה איך זה הולך להתבצע:
- בכל ערב אנחנו נשלח לך משימת הרגלים קצרה ופשוטה שתצטרכי לבצע ביום למחרת
- בכל יום אנחנו רוצים שתעדכני אותנו בהרגלים שעשית (דיווחים על ארוחות או הליכה)
- כל שאלה או משהו לא מובן מוזמנת ורצוי לשאול אנחנו פה בסוף כדי לעזור לך!! אז אל תתביישי
- בסוף הליווי נעשה איתך שיחת ייעוץ להמשך וניתן לך טיפים ודברים שאנחנו חושבים שאת צריכה לשפר

בסוף המטרה שלנו בליווי הזה היא להוכיח לך שלא צריך תפריט נוקשה, לוותר על בילויים עם המשפחה או על מאכלים שבא לך כדי להתחיל לראות ולהרגיש שינוי על הגוף

אז יאאלה תבואי בראש טוב מתחילים בראשון הקרוב!
תסמני לנו 👍 שקראת והכל ברור`,
  );
  return friday ? `${t}\n\nשבת שלום!` : t;
}

const HABITS = {
  water: '💧 שתי כוסות מים לפני כל ארוחה',
  walk: '🚶 הליכה של 10 דקות רצופות במהלך היום, במטרת הליכה בלבד - לא הליכה גנרית תוך כדי היום',
  late: '🍳 להתחיל לאכול 3 שעות אחרי הקימה',
  end22: '😴 לסיים לאכול ב22',
  veg: '🥗 להוסיף ירקות בכל ארוחה',
  plate: '🍛 לאכול כל ארוחה בצלחת אחת, בלי ריפילים',
};

/** 2. Tasks for day 1, Saturday 20:00. */
export const DAY1_TASKS = `שבוע טוב 🙌

כל ערב נשלח לך כאן את המשימות ליום למחרת, וזה מה שקורה מחר 👇

🗒️ *יום 1*

הרגלים למחר:

💧 שתיית שתי כוסות מים לפני כל ארוחה

${HABITS.walk}

${HABITS.late}`;

/** 3. First weighing, right after message 2. */
export const weighFirstEve = (gender: Gender) =>
  `מחר בבוקר זה היום הראשון שלך, אז לצלם תמונה של המשקל שיהיה אפשר לעקוב אחרי הירידה!
אני מצרף לך גם מדריך לאיך להישקל כמו שצריך -
${WEIGH_GUIDE}

${g(gender, 'תסמן', 'תסמני')} לנו 👍 שקיבלת והכל ברור!

בהצלחה 💪`;

const ack = (gender: Gender) => `${g(gender, 'תסמן', 'תסמני')} לנו 👍 שקיבלת והכל ברור!`;

/** 4-8. The evening messages (index 0..4 = sent Sunday..Thursday, 20:00). */
export function eveningMessage(index: number, gender: Gender): string {
  switch (index) {
    case 0:
      return `ערב טוב 🙌
מקווים שכיף לך עם ההרגלים, כי מחר אנחנו מוסיפים עוד אחד!

הכי חשוב זה עקביות, זה מה שבסוף יביא אותך לתוצאה ולאורח חיים בריא 💪

🗒️ *יום 2*

הרגלים למחר:

${HABITS.water}

${HABITS.walk}

${HABITS.late}

+ ${HABITS.end22}

${ack(gender)}`;
    case 1:
      return `יאללה, חצי דרך כבר מאחוריך!!
להמשיך לתת בראש, אלו ההרגלים למחר 👇

🗒️ *יום 3*

הרגלים למחר:

${HABITS.water}

${HABITS.walk}

${HABITS.late}

${HABITS.end22}

+ ${HABITS.veg}

${ack(gender)}`;
    case 2:
      return `שולחים לך משימות למחר 👇

🗒️ *יום 4*

הרגלים למחר:

${HABITS.water}

${HABITS.walk}

${HABITS.late}

${HABITS.end22}

${HABITS.veg}

+ ${HABITS.plate}

${ack(gender)}`;
    case 3:
      return `ערב טוב! מחר היום האחרון, אז לתת בראש 💪

🗒️ *יום 5*

הרגלים למחר, אותם הרגלים כמו היום:

${HABITS.water}

${HABITS.walk}

${HABITS.late}

${HABITS.end22}

${HABITS.veg}

${HABITS.plate}

${ack(gender)}`;
    default:
      return `ערב טוב! מקווים שעבר עליך יום מוצלח

מחר *שקילה בבוקר* (לצלם) ולשלוח לנו כאן, אז לשים שעון ⏰

מתוך כל ההרגלים שעשית השבוע, לבחור 2-3 שהתחברת אליהם ולהמשיך איתם באופן קבוע, זה ייתן לך אחלה של בסיס

${ack(gender)}`;
  }
}

/** 9. First weighing, Sunday 06:00. */
export const weighFirstMorning = (gender: Gender) =>
  `בוקר טוב! היום מתחילים 💪

לפני ש${g(gender, 'אתה אוכל ושותה, תעלה', 'את אוכלת ושותה, תעלי')} על המשקל ו${g(gender, 'תשלח', 'תשלחי')} לנו כאן תמונה

צירפנו לך מדריך קצר איך להישקל נכון
${WEIGH_GUIDE}`;

/** 10-14. The noon reminders (index 0..4 = Sunday..Thursday). */
export function noonReminder(index: number, gender: Gender): string {
  const update = g(gender, 'תעדכן', 'תעדכני');
  switch (index) {
    case 0:
      return `מה קורה? איך הולך היום הראשון ?

${update} אותנו מה כבר עשית מהמשימות 💪`;
    case 1:
      return `צהריים טובים! מזכירים לך את המשימות של היום

${update} אותנו איך הולך עד עכשיו 🙌`;
    case 2:
      return `מה קורה? מתזכרים אותך על ההרגלים של היום

מה אכלת עד עכשיו? ${g(gender, 'תשלח', 'תשלחי')} לנו תמונה של הצלחת`;
    case 3:
      return `צהריים טובים! איך הולך עם המשימות היום ?

אם משהו קשה לך ${g(gender, 'תכתוב', 'תכתבי')} לנו, אנחנו פה`;
    default:
      return `יאאלה יום אחרון!

${update} אותנו מה כבר עשית היום 🔥`;
  }
}

/** 15. The closing weighing, Friday 06:00. */
export const weighFinalMorning = (gender: Gender) =>
  `בוקר טוב! היום שקילת הסיום ⚖️

לפני ש${g(gender, 'אתה אוכל ושותה, תעלה', 'את אוכלת ושותה, תעלי')} על המשקל ו${g(gender, 'תשלח', 'תשלחי')} לנו כאן תמונה`;

/** 16. Friday 12:00, only for who did not send the weight. */
export const WEIGH_CHASE = 'מה קורה? עוד לא עדכנת אותנו במשקל?';

/** 17. The end. */
export const FINISH_LOST = 'כל הכבוד!! 👏';
export const finishNoLoss = (gender: Gender) =>
  `כל הכבוד, מבינים שאין ירידה לצערנו אבל מה שהכי חשוב זה שסיימנו 5 ימים של הרגלים 👏
משקל זה משהו שמשתנה מאוד מיום ליום ולא תמיד 5 ימים מספיקים לבדוק אם הייתה התקדמות

מה שחשוב זה ש${g(gender, 'תמשיך', 'תמשיכי')} עם 2-3 ההרגלים שהכי ${g(gender, 'התחברת', 'התחברת')} אליהם
שבת שלום!`;
export const FINISH_NO_WEIGHT = 'יש עדכון על המשקל?';

/** The private message to Zigger when someone finishes. */
export function finishSummary(
  fullName: string,
  gender: Gender,
  start: number | null,
  end: number | null,
): string {
  const who = `${fullName} ${g(gender, 'סיים', 'סיימה')} את הליווי.`;
  if (end == null) return `${who} משקל: לא נמסר משקל סיום. להוסיף לטבלת הלידים.`;
  if (start == null) return `${who} סוף: ${end}. לא נמסר משקל התחלה. להוסיף לטבלת הלידים.`;
  const diff = Math.round((end - start) * 10) / 10;
  const change = diff < 0 ? `ירד ${Math.abs(diff)}`.replace('ירד', g(gender, 'ירד', 'ירדה')) : diff === 0 ? 'ללא שינוי' : `עלה ${diff}`.replace('עלה', g(gender, 'עלה', 'עלתה'));
  return `${who} התחלה: ${start}, סוף: ${end}, שינוי: ${change} קילו. להוסיף לטבלת הלידים.`;
}
