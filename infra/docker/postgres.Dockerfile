# PostgreSQL 16 with pgvector (feature 016, ADR-0022). The base stays Alpine: the ready-made pgvector
# images are Debian, and another libc under an existing volume changes how text sorts.
FROM postgres:16-alpine AS pgvector
RUN apk add --no-cache build-base
ADD --checksum=sha256:4c51677b5620bce4544f06b34e354805ce05662be58927ae6119ce54c4d15952 https://github.com/pgvector/pgvector/archive/refs/tags/v1.0.0.tar.gz /tmp/pgvector.tar.gz
RUN mkdir /tmp/pgvector && tar -xzf /tmp/pgvector.tar.gz -C /tmp/pgvector --strip-components=1
# OPTFLAGS="": no -march=native, so the image also runs on another processor than the one that built it.
RUN make -C /tmp/pgvector OPTFLAGS="" with_llvm=no install DESTDIR=/out

FROM postgres:16-alpine
COPY --from=pgvector /out/ /
