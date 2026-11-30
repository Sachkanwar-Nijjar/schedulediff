FROM eclipse-temurin:21-jdk-jammy AS build
WORKDIR /build
ADD https://repo.maven.apache.org/maven2/org/xerial/sqlite-jdbc/3.47.1.0/sqlite-jdbc-3.47.1.0.jar /build/lib/sqlite-jdbc-3.47.1.0.jar
ADD https://repo.maven.apache.org/maven2/org/slf4j/slf4j-api/2.0.16/slf4j-api-2.0.16.jar /build/lib/slf4j-api-2.0.16.jar
ADD https://repo.maven.apache.org/maven2/org/slf4j/slf4j-nop/2.0.16/slf4j-nop-2.0.16.jar /build/lib/slf4j-nop-2.0.16.jar
RUN printf '%s\n' \
    '4164d95347aeab42b754cabb7945b93e54f29ddb2eded967dbe979b4045cb685  lib/sqlite-jdbc-3.47.1.0.jar' \
    'a12578dde1ba00bd9b816d388a0b879928d00bab3c83c240f7013bf4196c579a  lib/slf4j-api-2.0.16.jar' \
    'deca6c04ed35515a0a911fa44c0e836bee92c0c59d2e8fa9bab8ffbc464a9ba7  lib/slf4j-nop-2.0.16.jar' | sha256sum -c -
COPY *.java ./
COPY index.html app.js style.css ./
RUN mkdir -p classes/web dist \
    && javac --release 21 --add-modules jdk.httpserver -encoding UTF-8 -cp 'lib/*' -d classes *.java \
    && cp index.html app.js style.css classes/web/ \
    && jar --create --file dist/schedulediff.jar --main-class schedulediff.App -C classes .

FROM eclipse-temurin:21-jre-jammy
WORKDIR /app
COPY --from=build /build/dist/ dist/
COPY --from=build /build/lib/ lib/
ENV HOST=0.0.0.0 PORT=8090 DATABASE_PATH=/app/data/schedulediff.db
EXPOSE 8090
CMD ["java", "--add-modules", "jdk.httpserver", "-XX:MaxRAMPercentage=65.0", "-cp", "dist/schedulediff.jar:lib/*", "schedulediff.App"]
