-- Hand-written: Prisma cannot express vector index operator classes or
-- tsvector-maintenance triggers declaratively. See database-schema.md §3.

-- pgvector HNSW index — chosen over IVFFlat for recall/query-speed at our
-- scale without a training/list-count tuning step. Uses halfvec_cosine_ops
-- (not vector_cosine_ops): pgvector's HNSW caps out at 2000 dims for `vector`
-- but supports up to 4000 for `halfvec`, and text-embedding-3-large is 3072.
CREATE INDEX knowledge_chunks_embedding_hnsw_idx
  ON knowledge_chunks
  USING hnsw (embedding halfvec_cosine_ops);

-- Postgres full-text search trigger keeping courses.searchVector in sync.
CREATE FUNCTION courses_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW."searchVector" :=
    setweight(to_tsvector('english', coalesce(NEW.title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(NEW.subtitle, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(NEW.description, '')), 'C');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER courses_search_vector_trigger
  BEFORE INSERT OR UPDATE ON courses
  FOR EACH ROW EXECUTE FUNCTION courses_search_vector_update();
