CREATE TABLE chapter_cup_recipes (
  recipe uuid, edition integer, PRIMARY KEY(recipe,edition), FOREIGN KEY(recipe,edition) REFERENCES craft_recipes
);
CREATE TABLE chapter_cups (
  communion uuid PRIMARY KEY REFERENCES pro_communions, item uuid NOT NULL REFERENCES possessions,
  FOREIGN KEY(communion,item) REFERENCES possession_reservations(ref,item)
);
