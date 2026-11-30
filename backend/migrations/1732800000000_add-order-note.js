// Example of a follow-up schema change: shipped through the pipeline like any other change
exports.up = (pgm) => {
  pgm.sql('ALTER TABLE orders ADD COLUMN note TEXT CHECK (char_length(note) <= 200);');
};

exports.down = (pgm) => {
  pgm.sql('ALTER TABLE orders DROP COLUMN note;');
};
