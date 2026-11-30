-- The steps guide ("מדריך: העלאת צעדים", weeks 7–8): it had only a title and a
-- description, so the app opened a small window instead of the guide (the
-- weeks 7–8 video sends the trainees to it). The content is the coaches' guide
-- "איך לזוז יותר" (PDF, 21.11.2026), in the blocks the other guides use.
-- Safe to run more than once.

UPDATE public.program_content SET body = $guide$[
  {
    "type": "hero",
    "title": "איך לזוז יותר",
    "subtitle": "מדריך להעלאת צעדים",
    "visuals": ["running_shoe"]
  },
  {
    "type": "intro",
    "text": "הליכה היא אחת הדרכים **הטובות ביותר** לשמור על הבריאות. המדריך הזה יעזור לכם **להוסיף תנועה** לתוך השגרה הקיימת שלכם, **במינימום מאמץ**.",
    "visual": "brain"
  },
  {
    "type": "callout",
    "title": "הנוסחה לשילוב נכון: Habit Stacking, \"צימוד הרגלים\"",
    "text": "הדרך הקלה ביותר **לבנות הרגל** היא לחבר אותו להרגל קיים:\nבזמן שיחת טלפון **[הרגל נוכחי]** ← אני אלך במקום לשבת **[הרגל חדש]**.",
    "visual": "lightbulb"
  },
  {
    "type": "section",
    "icon": "walk",
    "title": "הרגלים ליישום מיידי",
    "items": [
      { "text": "**אחרי הקפה של הבוקר** ← צעידה של 5 דקות.", "icon": "coffee" },
      { "text": "**לפני ארוחת הצהריים** ← סיבוב קצר בחוץ.", "icon": "plate_big" },
      { "text": "**בשיחות טלפון** ← עמידה ותנועה בחדר.", "icon": "phone" },
      { "text": "**אחרי שחוזרים מהעבודה** ← סיבוב קצר באזור.", "icon": "running_shoe" },
      { "text": "**בזמן צחצוח השיניים** ← 2 דקות התהלכות בבית.", "icon": "clock" }
    ],
    "visual": "running_shoe"
  },
  {
    "type": "section",
    "icon": "star",
    "title": "3 עקרונות שיקלו עליכם",
    "visual": "lightbulb"
  },
  {
    "type": "principle",
    "number": "1",
    "title": "הפחתת חיכוך",
    "principle": "כמה שפחות צריך להתארגן, ככה יותר קל לצאת.",
    "practice": "תניחו בבוקר את נעלי הספורט בולטות ליד הדלת. ככה, ברגע שתחזרו הביתה, ה\"מאמץ\" שלכם להתארגן ולצאת להליכה יקטן משמעותית.",
    "visual": "running_shoe"
  },
  {
    "type": "principle",
    "number": "2",
    "title": "התקדמות הדרגתית",
    "principle": "מוסיפים קצת בכל שבוע, לא הכל בבת אחת.",
    "practice": "לא מנסים לשנות הכל בבת אחת. כל שבוע מוסיפים עוד צעד קטן:",
    "visual": "calendar"
  },
  {
    "type": "section",
    "icon": "calendar",
    "title": "שבוע אחרי שבוע",
    "items": [
      { "text": "**שבוע 1:** תלכו תוך כדי שיחות טלפון.", "icon": "phone" },
      { "text": "**שבוע 2:** תוסיפו הליכה יזומה במהלך היום.", "icon": "running_shoe" },
      { "text": "**שבוע 3:** תכוונו ללכת 1,000 צעדים מעל הממוצע היומי שלכם.", "icon": "trophy" }
    ],
    "visual": "calendar"
  },
  {
    "type": "principle",
    "number": "3",
    "title": "עקביות!",
    "principle": "אין דבר כזה שלמות.",
    "practice": "גם אם פספסתם יום אחד, **לא קרה כלום!** תחזרו לשגרה למחרת. אם תהיו עקביים אפילו ב-80–90 אחוז מהזמן, אתם תגיעו לתוצאות מטורפות.",
    "visual": "trophy"
  },
  {
    "type": "quote",
    "text": "בשביל לזוז יותר אתם לא צריכים לפנות כל יום שעה ביומן. רק להפסיק להתייחס להליכה כאל פרויקט, ולדעת לשלב אותה בשגרה.",
    "visual": "heart"
  }
]$guide$::jsonb
WHERE title = 'מדריך: העלאת צעדים' AND archived_at IS NULL;

-- Check: 1 row, 10 blocks. Return this.
SELECT title, jsonb_array_length(body) AS blocks
FROM public.program_content
WHERE title = 'מדריך: העלאת צעדים' AND archived_at IS NULL;
