-- סרטון ההסבר על האפליקציה: ראשון בדף התכנים, נפתח ביום 1, בפורמט טלפון (9:16) עם כפתורי פרקים.
insert into program_content (part_number, week_range, unlock_day, title, description, video_url, is_bonus, sort_order, content_type, body)
select 1, 'פתיחה', 1, 'איך משתמשים באפליקציה',
  'סיור בכל דפי האפליקציה. אפשר לקפוץ ישר לחלק שמעניין אתכם בכפתורים שמתחת לסרטון.',
  'bunny:781c5c63-d024-40fb-95a1-bea299c5cbc7', false, 1, 'video',
  '{"portrait": true, "chapters": [
    {"at": 0,   "label": "פתיחה"},
    {"at": 34,  "label": "דף הבית"},
    {"at": 127, "label": "דף האימונים"},
    {"at": 391, "label": "דף התכנים"},
    {"at": 496, "label": "דף ההתקדמות"},
    {"at": 615, "label": "דף הפרופיל"},
    {"at": 665, "label": "דף ההגדרות"},
    {"at": 753, "label": "הטבת חבר מביא חבר"},
    {"at": 774, "label": "הסבר הרגלים"},
    {"at": 809, "label": "שאלון התקדמות שבועי"}
  ]}'::jsonb
where not exists (select 1 from program_content where title = 'איך משתמשים באפליקציה' and archived_at is null);

select id, title, sort_order, unlock_day from program_content where title = 'איך משתמשים באפליקציה';
