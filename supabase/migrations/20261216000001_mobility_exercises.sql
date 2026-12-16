-- 11 new mobility exercises (seated on a chair, standing with support, lying on the bed).
-- The videos (MP4, same names) are uploaded to the Bunny "Exercise" collection by the partners,
-- then picked for each exercise in the admin's exercise library.
-- Like the other easy stretches: beginner, level 1, done for a time, fine for one who struggles and with no floor work.
insert into public.exercises (name, description, muscle_groups, equipment, difficulty, level, measure, tags)
select v.name, v.description, v.muscles, 'mobility', 'beginner', 1, 'time', array['struggling','no_floor']
from (values
  ('סיבובי קרסוליים בישיבה', 'יושבים על כיסא יציב, מרימים רגל אחת מעט מהרצפה ומסובבים לאט את כף הרגל לשני הכיוונים.', array['קרסוליים']),
  ('פתיחת מפשעה וגב תחתון בישיבה', 'יושבים על כיסא בפיסוק רחב, ידיים על הירכיים, ונשענים בעדינות קדימה מהאגן.', array['ירכיים','גב תחתון']),
  ('מתיחת צד בישיבה', 'יושבים על כיסא, יד אחת מעל הראש ונוטים בעדינות לצד השני. היד השנייה אוחזת במושב ליציבות.', array['צד הגוף']),
  ('תנועתיות קרסול מול קיר', 'ידיים על הקיר, רגל אחת קדימה. דוחפים את הברך לכיוון הקיר כשהעקב נשאר צמוד לרצפה.', array['קרסוליים','שוקיים']),
  ('חתול-גמל בעמידה', 'ידיים על שולחן או משענת כיסא, ברכיים מעט כפופות. מקמרים את הגב למעלה, ואז מקשתים בעדינות למטה.', array['גב']),
  ('מתיחת כופפי ירך בעמידה עם כיסא', 'אוחזים בגב כיסא ליציבות, צעד קטן אחורה עם רגל אחת ודוחפים בעדינות את האגן קדימה.', array['מכופפי ירך']),
  ('החלקת ידיים על קיר', 'עומדים עם הגב או הפנים לקיר ומחליקים את הידיים למעלה ככל שנוח, בלי כאב בכתף.', array['כתפיים']),
  ('משיכת ברך לחזה בשכיבה', 'שוכבים על הגב על המיטה ומושכים ברך אחת לכיוון החזה. אם קשה להגיע, נעזרים במגבת מאחורי הירך.', array['גב תחתון','ישבן']),
  ('מגבים עם הברכיים בשכיבה', 'שוכבים על הגב על המיטה, ברכיים כפופות וכפות רגליים על המיטה. מפילים לאט את שתי הברכיים יחד מצד לצד.', array['גב תחתון','ירכיים']),
  ('פתיחת פרפר בשכיבה', 'שוכבים על הגב על המיטה, מצמידים את כפות הרגליים ופותחים בעדינות את הברכיים לצדדים.', array['ירכיים']),
  ('התמתחות מלאה בשכיבה', 'שוכבים על הגב על המיטה, מיישרים את הרגליים למטה ואת הידיים מעל הראש, ומתמתחים לאורך כל הגוף.', array['כל הגוף'])
) as v(name, description, muscles)
where not exists (select 1 from public.exercises e where e.name = v.name);
