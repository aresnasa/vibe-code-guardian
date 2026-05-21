/**
 * Database Management Module - Type Definitions
 */

/** Supported database types */
export type DatabaseType = 'mysql' | 'postgresql' | 'redis' | 'mongodb' | 'kafka' | 'cassandra' | 'clickhouse' | 'doris';

/** Connection status */
export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

/** Database connection configuration */
export interface DatabaseConnection {
    id: string;
    name: string;
    type: DatabaseType;
    host: string;
    port: number;
    username?: string;
    password?: string;
    database?: string;
    /** Additional connection options (key-value pairs) */
    options?: Record<string, string>;
    status: ConnectionStatus;
    lastConnected?: number;
    createdAt: number;
}

/** Query result */
export interface QueryResult {
    columns: string[];
    rows: Record<string, unknown>[];
    rowCount?: number;
    affectedRows?: number;
    executionTime: number;
    error?: string;
}

/** Database/Schema info */
export interface DatabaseInfo {
    name: string;
    type: 'database' | 'schema' | 'keyspace';
    tables?: TableInfo[];
}

/** Table info */
export interface TableInfo {
    name: string;
    schema?: string;
    type: 'table' | 'view' | 'collection' | 'topic' | 'stream';
    rowCount?: number;
    columns?: ColumnInfo[];
}

/** Column info */
export interface ColumnInfo {
    name: string;
    type: string;
    nullable: boolean;
    defaultValue?: string;
    isPrimaryKey?: boolean;
}

/** CLI tool availability */
export interface CliToolInfo {
    name: string;
    path?: string;
    version?: string;
    available: boolean;
}

/** Database type metadata */
export interface DatabaseTypeMeta {
    type: DatabaseType;
    label: string;
    icon: string;
    defaultPort: number;
    cliTool: string;
    description: string;
    protocolLabel: string;
}

/** All supported database types metadata */
export const DATABASE_TYPE_META: Record<DatabaseType, DatabaseTypeMeta> = {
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