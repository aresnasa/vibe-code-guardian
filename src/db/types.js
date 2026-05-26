"use strict";
/**
 * Database Management Module - Type Definitions
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DATABASE_TYPE_META = void 0;
/** All supported database types metadata */
exports.DATABASE_TYPE_META = {
    mysql: {
        type: 'mysql',
        label: 'MySQL',
        icon: '🗄️',
        defaultPort: 3306,
        cliTool: 'mysql',
        description: 'MySQL Database',
        protocolLabel: 'MySQL Protocol'
    },
    postgresql: {
        type: 'postgresql',
        label: 'PostgreSQL',
        icon: '🐘',
        defaultPort: 5432,
        cliTool: 'psql',
        description: 'PostgreSQL Database',
        protocolLabel: 'PostgreSQL Protocol'
    },
    redis: {
        type: 'redis',
        label: 'Redis',
        icon: '🔴',
        defaultPort: 6379,
        cliTool: 'redis-cli',
        description: 'Redis In-Memory Data Store',
        protocolLabel: 'RESP Protocol'
    },
    mongodb: {
        type: 'mongodb',
        label: 'MongoDB',
        icon: '🍃',
        defaultPort: 27017,
        cliTool: 'mongosh',
        description: 'MongoDB Document Database',
        protocolLabel: 'MongoDB Wire Protocol'
    },
    kafka: {
        type: 'kafka',
        label: 'Kafka',
        icon: '📊',
        defaultPort: 9092,
        cliTool: 'kafka-topics.sh',
        description: 'Apache Kafka Message Broker',
        protocolLabel: 'Kafka Protocol'
    },
    cassandra: {
        type: 'cassandra',
        label: 'Cassandra',
        icon: '🔮',
        defaultPort: 9042,
        cliTool: 'cqlsh',
        description: 'Apache Cassandra Database',
        protocolLabel: 'CQL Protocol'
    },
    clickhouse: {
        type: 'clickhouse',
        label: 'ClickHouse',
        icon: '⚡',
        defaultPort: 9000,
        cliTool: 'clickhouse-client',
        description: 'ClickHouse Columnar Database',
        protocolLabel: 'ClickHouse Native Protocol'
    },
    doris: {
        type: 'doris',
        label: 'Doris',
        icon: '🦋',
        defaultPort: 9030,
        cliTool: 'mysql',
        description: 'Apache Doris (MySQL Protocol)',
        protocolLabel: 'MySQL Protocol (Doris)'
    }
};
//# sourceMappingURL=types.js.map