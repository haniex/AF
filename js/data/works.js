// Real works of AF STUDIO for the public page (migrated from the original site's portfolio,
// the same records as supabase/migrations/20261125000004_seed.sql). Images live in /images.
// The 'aether' record is NOT included: it used a stock photo, not a work of the studio.
export const WORKS = [
 {
  "id": "aurora",
  "category": "arch",
  "year": "2025",
  "title_ru": "Aurora Residence",
  "title_en": "Aurora Residence",
  "lead_ru": "Архитектурная визуализация современной виллы на побережье.",
  "lead_en": "Architectural visualization of a modern coastal villa.",
  "time_ru": "3 недели",
  "time_en": "3 weeks",
  "result_ru": "8 ракурсов 6K + сумеречная серия",
  "result_en": "8 × 6K angles + dusk series",
  "cover": "images/aurora.jpg",
  "gallery": [
   "images/aurora.jpg",
   "images/aurora-2.jpg",
   "images/aurora-3.jpg"
  ],
  "tools": [
   "Blender",
   "Cinema 4D",
   "Redshift",
   "Photoshop"
  ]
 },
 {
  "id": "haniex",
  "category": "product",
  "year": "2024",
  "title_ru": "Haniex",
  "title_en": "Haniex",
  "lead_ru": "Фотореалистичная визуализация премиальных наушников.",
  "lead_en": "Photorealistic visualization of premium headphones.",
  "time_ru": "2,5 недели",
  "time_en": "2.5 weeks",
  "result_ru": "12 кадров 4K + 8-сек turntable + исходники",
  "result_en": "12 × 4K frames + 8s turntable + source files",
  "cover": "images/haniex.jpg",
  "gallery": [
   "images/haniex.jpg",
   "images/haniex-2.jpg",
   "images/haniex-3.jpg"
  ],
  "tools": [
   "Blender",
   "Octane",
   "Substance",
   "After Effects",
   "Photoshop"
  ]
 },
 {
  "id": "urban",
  "category": "arch",
  "year": "2024",
  "title_ru": "Urban Pulse",
  "title_en": "Urban Pulse",
  "lead_ru": "Концептуальный городской пейзаж будущего.",
  "lead_en": "Conceptual future cityscape.",
  "time_ru": "1,5 недели",
  "time_en": "1.5 weeks",
  "result_ru": "Key art 8K + 3 варианта освещения",
  "result_en": "Key art 8K + 3 lighting variants",
  "cover": "images/urban.jpg",
  "gallery": [
   "images/urban.jpg",
   "images/urban-2.jpg",
   "images/urban-3.jpg"
  ],
  "tools": [
   "Blender",
   "Photoshop",
   "After Effects"
  ]
 },
 {
  "id": "lumina",
  "category": "product",
  "year": "2024",
  "title_ru": "Lumina Bottle",
  "title_en": "Lumina Bottle",
  "lead_ru": "3D-визуализация флакона люксовых духов.",
  "lead_en": "3D visualization of a luxury perfume bottle.",
  "time_ru": "10 дней",
  "time_en": "10 days",
  "result_ru": "6 ключевых кадров + варианты фона",
  "result_en": "6 key frames + background variants",
  "cover": "images/lumina.jpg",
  "gallery": [
   "images/lumina.jpg",
   "images/lumina-2.jpg",
   "images/lumina-3.jpg"
  ],
  "tools": [
   "Blender",
   "Octane",
   "Photoshop"
  ]
 },
 {
  "id": "echo",
  "category": "motion",
  "year": "2025",
  "title_ru": "Echo Sphere",
  "title_en": "Echo Sphere",
  "lead_ru": "Motion-идентификация и 3D-анимация для tech-бренда.",
  "lead_en": "Motion identity and 3D animation for a tech brand.",
  "time_ru": "2 недели",
  "time_en": "2 weeks",
  "result_ru": "15с ролик + loop 10с + stil frames",
  "result_en": "15s film + 10s loop + still frames",
  "cover": "images/echo.jpg",
  "gallery": [
   "images/echo.jpg",
   "images/echo-2.jpg",
   "images/echo-3.jpg"
  ],
  "tools": [
   "Cinema 4D",
   "Octane",
   "After Effects"
  ]
 },
 {
  "id": "neon",
  "category": "product",
  "year": "2023",
  "title_ru": "Neon Drift",
  "title_en": "Neon Drift",
  "lead_ru": "Концепт-кар в неоновом стиле.",
  "lead_en": "Neon-style concept car.",
  "time_ru": "3 недели",
  "time_en": "3 weeks",
  "result_ru": "6 кадров 5K + material breakdown",
  "result_en": "6 × 5K frames + material breakdown",
  "cover": "images/neon.jpg",
  "gallery": [
   "images/neon.jpg",
   "images/neon-2.jpg",
   "images/neon-3.jpg"
  ],
  "tools": [
   "Blender",
   "Octane",
   "Photoshop"
  ]
 },
 {
  "id": "vertex",
  "category": "character",
  "year": "2023",
  "title_ru": "Vertex",
  "title_en": "Vertex",
  "lead_ru": "Игровой персонаж: от скульпта до ригга.",
  "lead_en": "Game character: from sculpt to rig.",
  "time_ru": "4 недели",
  "time_en": "4 weeks",
  "result_ru": "Game-ready модель + 5 анимаций",
  "result_en": "Game-ready model + 5 animations",
  "cover": "images/vertex.jpg",
  "gallery": [
   "images/vertex.jpg",
   "images/vertex-2.jpg",
   "images/vertex-3.jpg"
  ],
  "tools": [
   "ZBrush",
   "Blender",
   "Substance",
   "Unreal Engine"
  ]
 }
];

// Services of the studio (same records as the services table in the seed migration;
// the Russian titles of two services are written in Russian here instead of English).
export const SERVICES = [
 {
  "id": "product",
  "title_ru": "Продуктовая визуализация",
  "title_en": "Product visualization",
  "desc_ru": "Фотореалистичные рендеры товаров для e-commerce, рекламы и презентаций. От простых объектов до сложных сборок.",
  "desc_en": "Photorealistic product renders for e-commerce, advertising and presentations. From simple objects to complex assemblies."
 },
 {
  "id": "arch",
  "title_ru": "Архитектурная визуализация",
  "title_en": "Architectural visualization",
  "desc_ru": "Экстерьеры и интерьеры любой сложности. От эскиза до финального рендера и анимации.",
  "desc_en": "Exteriors and interiors of any complexity. From sketch to final render and animation."
 },
 {
  "id": "character",
  "title_ru": "Дизайн персонажей",
  "title_en": "Character Design",
  "desc_ru": "Создание персонажей для игр, анимации и рекламы. От концепта до ригга и готовой модели.",
  "desc_en": "Characters for games, animation and advertising. From concept to rig and production-ready model."
 },
 {
  "id": "motion",
  "title_ru": "Анимация и моушн-графика",
  "title_en": "Motion & Animation",
  "desc_ru": "3D-анимация, motion-графика и брендинговые ролики. От 5-секундных loops до полноценных фильмов.",
  "desc_en": "3D animation, motion graphics and brand films. From 5-second loops to full films."
 }
];
