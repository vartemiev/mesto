import type { DatabaseSync } from 'node:sqlite';

export function seedResources(db: DatabaseSync) {
  if (!db.prepare('SELECT id FROM resources LIMIT 1').get()) {
    const insert = db.prepare(`
      INSERT INTO resources (name, kind, capacity, location, description) VALUES (?, ?, ?, ?, ?)
    `);
    db.exec('BEGIN');
    try {
      insert.run(
        'Атлас',
        'room',
        8,
        '2 этаж · восточное крыло',
        'Большой стол, экран и доска. Для совместной работы и встреч с командой.',
      );
      insert.run(
        'Тихая',
        'room',
        2,
        '2 этаж · у окна',
        'Небольшая переговорная для созвонов и разговоров один на один.',
      );
      insert.run(
        'Орбита',
        'room',
        6,
        '3 этаж · центральное крыло',
        'Круглый стол, видеосвязь и много места для новых идей.',
      );
      insert.run(
        'Проектор Epson',
        'equipment',
        1,
        '2 этаж · стойка администратора',
        'Портативный проектор с HDMI. Кабель и пульт в комплекте.',
      );
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}
