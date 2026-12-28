const db = require('./db');
const bcrypt = require('bcryptjs');

const syncSchema = async () => {
    console.log('[MIGRATION] Starting database synchronization...');
    
    try {
        // 1. Ensure core tables exist (Idempotent)
        const coreTables = [
            `CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                email VARCHAR(255) UNIQUE NOT NULL,
                password VARCHAR(255) NOT NULL,
                role VARCHAR(20) DEFAULT 'owner',
                can_settle_bill BOOLEAN DEFAULT false,
                hotel_id INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS hotels (
                id SERIAL PRIMARY KEY,
                owner_id INTEGER REFERENCES users(id),
                name VARCHAR(255) NOT NULL,
                phone VARCHAR(20),
                location TEXT,
                logo_url TEXT,
                upi_id VARCHAR(255),
                subscription_amount DECIMAL(10,2) DEFAULT 0,
                subscription_valid_until TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS master_menu (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) UNIQUE NOT NULL,
                category_name VARCHAR(100),
                description TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS categories (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                name VARCHAR(100) NOT NULL,
                marathi_name VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                is_deleted BOOLEAN DEFAULT false,
                menu_number INTEGER DEFAULT 1
            )`,
            `CREATE TABLE IF NOT EXISTS menu_items (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                master_id INTEGER REFERENCES master_menu(id) ON DELETE SET NULL,
                category_id INTEGER REFERENCES categories(id) ON DELETE CASCADE,
                name VARCHAR(255) NOT NULL,
                price DECIMAL(10,2) NOT NULL,
                description TEXT,
                is_available BOOLEAN DEFAULT true,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                is_deleted BOOLEAN DEFAULT false,
                menu_number INTEGER DEFAULT 1,
                item_number INTEGER
            )`,
            `CREATE TABLE IF NOT EXISTS rooms (
                id SERIAL PRIMARY KEY, 
                hotel_id integer REFERENCES hotels(id) ON DELETE CASCADE, 
                room_number character varying(50) NOT NULL, 
                room_name character varying(255), 
                floor character varying(50) DEFAULT 'Floor 1', 
                status character varying(50) DEFAULT 'available', 
                created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP, 
                UNIQUE (hotel_id, room_number)
            )`,
            `CREATE TABLE IF NOT EXISTS tables (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                table_number VARCHAR(50) NOT NULL,
                capacity INTEGER DEFAULT 4,
                status VARCHAR(20) DEFAULT 'available',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                floor VARCHAR(50) DEFAULT 'Floor 1',
                menu_number INTEGER DEFAULT 1,
                UNIQUE (hotel_id, floor, table_number)
            )`,
            `CREATE TABLE IF NOT EXISTS orders (
                id SERIAL PRIMARY KEY,
                table_id INTEGER REFERENCES tables(id) ON DELETE CASCADE,
                room_id INTEGER REFERENCES rooms(id) ON DELETE CASCADE,
                status VARCHAR(20) DEFAULT 'active',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS bills (
                id SERIAL PRIMARY KEY,
                order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
                total_amount DECIMAL(10,2) DEFAULT 0,
                gst DECIMAL(10,2) DEFAULT 0,
                cgst DECIMAL(10,2) DEFAULT 0,
                sgst DECIMAL(10,2) DEFAULT 0,
                round_off DECIMAL(10,2) DEFAULT 0,
                final_amount DECIMAL(10,2) DEFAULT 0,
                discount_percentage DECIMAL(5,2) DEFAULT 0,
                discount_type VARCHAR(20) DEFAULT 'percentage',
                discount_amount DECIMAL(10,2) DEFAULT 0,
                cash_amount DECIMAL(10,2) DEFAULT 0,
                online_amount DECIMAL(10,2) DEFAULT 0,
                is_paid BOOLEAN DEFAULT false,
                payment_method VARCHAR(20),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS order_items (
                id SERIAL PRIMARY KEY,
                order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
                menu_item_id INTEGER REFERENCES menu_items(id),
                quantity INTEGER NOT NULL,
                printed_quantity INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                notes TEXT DEFAULT '',
                sequence INTEGER DEFAULT 0,
                UNIQUE (order_id, menu_item_id)
            )`,
            `CREATE TABLE IF NOT EXISTS order_chats (
                id SERIAL PRIMARY KEY,
                order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
                sender VARCHAR(20) NOT NULL,
                message TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS subscription_history (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                amount DECIMAL(10,2) NOT NULL,
                months_added INTEGER NOT NULL,
                valid_from TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                valid_until TIMESTAMP NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS inventory_categories (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                name VARCHAR(100) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS inventory_items (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                category_id INTEGER REFERENCES inventory_categories(id) ON DELETE SET NULL,
                name VARCHAR(255) NOT NULL,
                unit VARCHAR(50) NOT NULL,
                current_stock DECIMAL(12,4) DEFAULT 0,
                minimum_stock DECIMAL(12,4) DEFAULT 0,
                purchase_rate DECIMAL(10,2) DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS suppliers (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                name VARCHAR(255) NOT NULL,
                phone VARCHAR(50),
                email VARCHAR(255),
                address TEXT,
                gst_number VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS purchase_entries (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
                invoice_number VARCHAR(100),
                invoice_date DATE,
                total_amount DECIMAL(10,2) DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS purchase_entry_items (
                id SERIAL PRIMARY KEY,
                purchase_entry_id INTEGER REFERENCES purchase_entries(id) ON DELETE CASCADE,
                inventory_item_id INTEGER REFERENCES inventory_items(id) ON DELETE CASCADE,
                quantity DECIMAL(12,4) NOT NULL,
                rate DECIMAL(10,2) NOT NULL,
                amount DECIMAL(10,2) NOT NULL
            )`,
            `CREATE TABLE IF NOT EXISTS stock_transactions (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                inventory_item_id INTEGER REFERENCES inventory_items(id) ON DELETE CASCADE,
                transaction_type VARCHAR(50) NOT NULL,
                quantity DECIMAL(12,4) NOT NULL,
                reference_type VARCHAR(50),
                reference_id INTEGER,
                remarks TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS recipes (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                product_id INTEGER REFERENCES menu_items(id) ON DELETE CASCADE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (hotel_id, product_id)
            )`,
            `CREATE TABLE IF NOT EXISTS recipe_items (
                id SERIAL PRIMARY KEY,
                recipe_id INTEGER REFERENCES recipes(id) ON DELETE CASCADE,
                inventory_item_id INTEGER REFERENCES inventory_items(id) ON DELETE CASCADE,
                quantity_required DECIMAL(12,4) NOT NULL,
                UNIQUE (recipe_id, inventory_item_id)
            )`,
            `CREATE TABLE IF NOT EXISTS credits (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                bill_id INTEGER REFERENCES bills(id) ON DELETE CASCADE,
                party_type VARCHAR(20) NOT NULL,
                vendor_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
                customer_name VARCHAR(255),
                customer_phone VARCHAR(50),
                amount DECIMAL(10,2) NOT NULL,
                status VARCHAR(20) DEFAULT 'pending',
                settled_at TIMESTAMP,
                settlement_payment_method VARCHAR(20),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS expenses (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                title VARCHAR(255) NOT NULL,
                description TEXT,
                amount DECIMAL(10,2) NOT NULL,
                expense_date TIMESTAMP NOT NULL,
                category VARCHAR(100) NOT NULL,
                payment_method VARCHAR(50) NOT NULL,
                created_by VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS credit_payments (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                credit_id INTEGER REFERENCES credits(id) ON DELETE CASCADE,
                amount_paid DECIMAL(10,2) NOT NULL,
                payment_method VARCHAR(50) NOT NULL,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS cancelled_orders (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                order_number VARCHAR(100) NOT NULL,
                table_id INTEGER,
                table_number VARCHAR(100),
                floor VARCHAR(100),
                cancel_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                cancelled_by VARCHAR(255),
                items_json TEXT NOT NULL,
                total_quantity INTEGER DEFAULT 0,
                total_amount DECIMAL(10,2) DEFAULT 0,
                cancellation_reason TEXT,
                kot_status VARCHAR(50) DEFAULT 'Not Printed',
                billing_status VARCHAR(50) DEFAULT 'Not Settled',
                cancellation_type VARCHAR(50) DEFAULT 'full_order',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS cancelled_order_items (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                order_id INTEGER NOT NULL,
                table_id INTEGER NOT NULL,
                order_item_id INTEGER,
                menu_item_id INTEGER,
                item_number INTEGER,
                item_name VARCHAR(255) NOT NULL,
                marathi_name VARCHAR(255),
                cancelled_quantity INTEGER NOT NULL,
                original_quantity INTEGER DEFAULT 0,
                cancellation_details TEXT,
                kot_was_printed BOOLEAN DEFAULT false,
                kot_printed_count INTEGER DEFAULT 0,
                kot_printed_quantity INTEGER DEFAULT 0,
                last_kot_printed_at TIMESTAMP,
                cancelled_by VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS kot_logs (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                order_id INTEGER,
                kot_number INTEGER NOT NULL,
                kot_date VARCHAR(10) NOT NULL,
                table_name VARCHAR(100),
                waiter_name VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`,
            `CREATE TABLE IF NOT EXISTS table_sections (
                id SERIAL PRIMARY KEY,
                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                section_name VARCHAR(100) NOT NULL,
                sort_order INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (hotel_id, section_name)
            )`
        ];

        for (const query of coreTables) {
            await db.query(query);
        }

        // 2. Performance Indexes (Non-blocking)
        const indexQueries = [
            'CREATE INDEX IF NOT EXISTS idx_categories_hotel_id ON categories(hotel_id)',
            'CREATE INDEX IF NOT EXISTS idx_menu_items_hotel_id ON menu_items(hotel_id)',
            'CREATE INDEX IF NOT EXISTS idx_menu_items_category_id ON menu_items(category_id)',
            'CREATE INDEX IF NOT EXISTS idx_tables_hotel_id ON tables(hotel_id)',
            'CREATE INDEX IF NOT EXISTS idx_orders_table_id ON orders(table_id)',
            'CREATE INDEX IF NOT EXISTS idx_bills_order_id ON bills(order_id)',
            'CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id)',
            'CREATE INDEX IF NOT EXISTS idx_subscription_history_hotel_id ON subscription_history(hotel_id)',
            'CREATE INDEX IF NOT EXISTS idx_inventory_items_hotel_id ON inventory_items(hotel_id)',
            'CREATE INDEX IF NOT EXISTS idx_inventory_items_category_id ON inventory_items(category_id)',
            'CREATE INDEX IF NOT EXISTS idx_suppliers_hotel_id ON suppliers(hotel_id)',
            'CREATE INDEX IF NOT EXISTS idx_purchase_entries_hotel_id ON purchase_entries(hotel_id)',
            'CREATE INDEX IF NOT EXISTS idx_purchase_entry_items_entry ON purchase_entry_items(purchase_entry_id)',
            'CREATE INDEX IF NOT EXISTS idx_stock_trans_hotel_item ON stock_transactions(hotel_id, inventory_item_id)',
            'CREATE INDEX IF NOT EXISTS idx_recipes_hotel_prod ON recipes(hotel_id, product_id)',
            'CREATE INDEX IF NOT EXISTS idx_recipe_items_recipe ON recipe_items(recipe_id)',
            'CREATE INDEX IF NOT EXISTS idx_credits_hotel_id ON credits(hotel_id)',
            'CREATE INDEX IF NOT EXISTS idx_credits_bill_id ON credits(bill_id)',
            'CREATE INDEX IF NOT EXISTS idx_credits_vendor_id ON credits(vendor_id)',
            'CREATE INDEX IF NOT EXISTS idx_expenses_hotel_id ON expenses(hotel_id)',
            'CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date)',
            'CREATE INDEX IF NOT EXISTS idx_cancelled_orders_hotel_id ON cancelled_orders(hotel_id)',
            'CREATE INDEX IF NOT EXISTS idx_cancelled_orders_date ON cancelled_orders(cancel_date)',
            'CREATE INDEX IF NOT EXISTS idx_cancelled_order_items_order_id ON cancelled_order_items(order_id)',
            'CREATE INDEX IF NOT EXISTS idx_kot_logs_hotel_date ON kot_logs(hotel_id, kot_date)',
            'CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_recipes ON recipes(hotel_id, product_id)',
            'CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_recipe_items ON recipe_items(recipe_id, inventory_item_id)'
        ];

        for (const query of indexQueries) {
            try {
                await db.query(query);
            } catch (e) {
                console.warn(`[MIGRATION] Index skip: ${e.message}`);
            }
        }

        // 3. Schema Evolution (Column Checks)
        const migrations = [
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS hotel_id INTEGER",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS app_language VARCHAR(20) DEFAULT 'en'",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS menu_language VARCHAR(20)",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS print_lang_kot VARCHAR(20) DEFAULT 'en'",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS print_lang_bill VARCHAR(20) DEFAULT 'en'",
            "ALTER TABLE categories ADD COLUMN IF NOT EXISTS hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE",
            "ALTER TABLE categories ADD COLUMN IF NOT EXISTS marathi_name VARCHAR(255)",
            "ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS marathi_name VARCHAR(255)",
            "ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS is_available BOOLEAN DEFAULT true",
            "ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS description TEXT",
            "ALTER TABLE order_items ADD COLUMN IF NOT EXISTS printed_quantity INTEGER DEFAULT 0",
            "ALTER TABLE order_items ADD COLUMN IF NOT EXISTS max_quantity INTEGER DEFAULT 0",
            "UPDATE order_items SET max_quantity = quantity WHERE max_quantity IS NULL OR max_quantity = 0",
            "WITH duplicates AS (SELECT id, ROW_NUMBER() OVER (PARTITION BY order_id, menu_item_id ORDER BY created_at) as rn FROM order_items WHERE menu_item_id IS NOT NULL) DELETE FROM order_items WHERE id IN (SELECT id FROM duplicates WHERE rn > 1)",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(20) DEFAULT 'owner'",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS can_settle_bill BOOLEAN DEFAULT false",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS owner_id INTEGER",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS phone VARCHAR(20)",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS location TEXT",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS logo_url TEXT",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS upi_id VARCHAR(255)",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS subscription_amount DECIMAL(10,2) DEFAULT 0",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS subscription_valid_until TIMESTAMP",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS gst_percentage DECIMAL(5,2) DEFAULT 5",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS is_service_stopped BOOLEAN DEFAULT false",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS printer_size VARCHAR(10) DEFAULT '80mm'",
            "ALTER TABLE tables ADD COLUMN IF NOT EXISTS capacity INTEGER DEFAULT 4",
            "ALTER TABLE tables ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'available'",
            "ALTER TABLE tables ADD COLUMN IF NOT EXISTS floor VARCHAR(50) DEFAULT 'Floor 1'",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS room_id INTEGER REFERENCES rooms(id) ON DELETE CASCADE",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS owner_message TEXT",
            "ALTER TABLE table_sections ADD COLUMN IF NOT EXISTS sort_order INTEGER",
            "UPDATE table_sections SET sort_order = id WHERE sort_order IS NULL",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS guest_note TEXT",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS is_delivered BOOLEAN DEFAULT false",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS source VARCHAR(20) DEFAULT 'admin'",
            "ALTER TABLE rooms ADD COLUMN IF NOT EXISTS guest_name VARCHAR(255)",
            "ALTER TABLE rooms ADD COLUMN IF NOT EXISTS guest_phone VARCHAR(20)",
            "ALTER TABLE rooms ADD COLUMN IF NOT EXISTS booking_days INTEGER",
            "ALTER TABLE rooms ADD COLUMN IF NOT EXISTS total_cost DECIMAL(10,2)",
            "ALTER TABLE rooms ADD COLUMN IF NOT EXISTS check_in_date TIMESTAMP",
            "ALTER TABLE bills ADD COLUMN IF NOT EXISTS discount_percentage DECIMAL(5,2) DEFAULT 0",
            "ALTER TABLE bills ADD COLUMN IF NOT EXISTS is_paid BOOLEAN DEFAULT false",
            "ALTER TABLE bills ADD COLUMN IF NOT EXISTS payment_method VARCHAR(20)",
            "ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE",
            "ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS master_id INTEGER REFERENCES master_menu(id) ON DELETE SET NULL",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS billing_method VARCHAR(20) DEFAULT 'qz'",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS is_prepared BOOLEAN DEFAULT false",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS waiter_name VARCHAR(100)",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS kot_sent_at TIMESTAMP",
            "ALTER TABLE categories ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT false",
            "ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT false",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS fssai_number VARCHAR(255)",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS email VARCHAR(255)",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS allow_negative_stock BOOLEAN DEFAULT false",
            "ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS lang VARCHAR(10) DEFAULT 'en'",
            "ALTER TABLE credits ADD COLUMN IF NOT EXISTS paid_amount DECIMAL(10,2) DEFAULT 0",
            "ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT false",
            "ALTER TABLE expenses ADD COLUMN IF NOT EXISTS expense_type VARCHAR(50) DEFAULT 'general'",
            "ALTER TABLE expenses ADD COLUMN IF NOT EXISTS vendor_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL",
            "ALTER TABLE expenses ADD COLUMN IF NOT EXISTS vendor_name VARCHAR(255)",
            "ALTER TABLE expenses ADD COLUMN IF NOT EXISTS vendor_phone VARCHAR(50)",
            "ALTER TABLE expenses ADD COLUMN IF NOT EXISTS staff_name VARCHAR(255)",
            "ALTER TABLE expenses ADD COLUMN IF NOT EXISTS salary_month VARCHAR(100)",
            "ALTER TABLE order_items ADD COLUMN IF NOT EXISTS is_manual BOOLEAN DEFAULT false",
            "ALTER TABLE order_items ADD COLUMN IF NOT EXISTS custom_name VARCHAR(255)",
            "ALTER TABLE order_items ADD COLUMN IF NOT EXISTS custom_price DECIMAL(10,2)",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS cgst_percentage DECIMAL(5,2) DEFAULT 0",
            "ALTER TABLE hotels ADD COLUMN IF NOT EXISTS sgst_percentage DECIMAL(5,2) DEFAULT 0",
            "ALTER TABLE bills ADD COLUMN IF NOT EXISTS cgst DECIMAL(10,2) DEFAULT 0",
            "ALTER TABLE bills ADD COLUMN IF NOT EXISTS sgst DECIMAL(10,2) DEFAULT 0",
            "ALTER TABLE bills ADD COLUMN IF NOT EXISTS round_off DECIMAL(10,2) DEFAULT 0",
            "ALTER TABLE bills ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT ''",
            "ALTER TABLE bills ADD COLUMN IF NOT EXISTS cash_amount DECIMAL(10,2) DEFAULT 0",
            "ALTER TABLE bills ADD COLUMN IF NOT EXISTS online_amount DECIMAL(10,2) DEFAULT 0",
            "ALTER TABLE bills ADD COLUMN IF NOT EXISTS discount_type VARCHAR(20) DEFAULT 'percentage'",
            "ALTER TABLE bills ADD COLUMN IF NOT EXISTS discount_amount DECIMAL(10,2) DEFAULT 0",
            "ALTER TABLE bills ADD COLUMN IF NOT EXISTS bill_number INTEGER",
            "UPDATE bills SET cash_amount = final_amount WHERE (cash_amount IS NULL OR cash_amount = 0) AND (online_amount IS NULL OR online_amount = 0) AND LOWER(payment_method) = 'cash'",
            "UPDATE bills SET online_amount = final_amount WHERE (cash_amount IS NULL OR cash_amount = 0) AND (online_amount IS NULL OR online_amount = 0) AND LOWER(payment_method) IN ('upi', 'online', 'card')",
            "UPDATE bills SET online_amount = CASE WHEN final_amount <= 0 THEN 0 WHEN cash_amount > final_amount THEN 0 ELSE ROUND(final_amount - cash_amount, 2) END, cash_amount = CASE WHEN final_amount <= 0 THEN 0 WHEN cash_amount > final_amount THEN final_amount ELSE cash_amount END WHERE LOWER(payment_method) = 'partial' AND ROUND(COALESCE(cash_amount, 0) + COALESCE(online_amount, 0), 2) != ROUND(final_amount, 2)",
            "ALTER TABLE categories ADD COLUMN IF NOT EXISTS menu_number INTEGER DEFAULT 1",
            "ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS menu_number INTEGER DEFAULT 1",
            "ALTER TABLE tables ADD COLUMN IF NOT EXISTS menu_number INTEGER DEFAULT 1",
            "ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS item_number INTEGER",
            "ALTER TABLE order_items ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT ''",
            "ALTER TABLE order_items ADD COLUMN IF NOT EXISTS sequence INTEGER DEFAULT 0",
            "ALTER TABLE orders ADD COLUMN IF NOT EXISTS kot_number INTEGER",
            "CREATE TABLE IF NOT EXISTS section_menus (id SERIAL PRIMARY KEY, hotel_id INTEGER, section_name VARCHAR(100) NOT NULL, menu_number INTEGER DEFAULT 1, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE (hotel_id, section_name))",
            "CREATE TABLE IF NOT EXISTS hotel_menus (id SERIAL PRIMARY KEY, hotel_id INTEGER, menu_number INTEGER NOT NULL, name VARCHAR(100) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE (hotel_id, menu_number))",
            
            // 4. Critical Unique Indexes (for ON CONFLICT logic)
            "CREATE UNIQUE INDEX IF NOT EXISTS unique_active_table_order ON orders (table_id) WHERE status = 'active' AND table_id IS NOT NULL",
            "CREATE UNIQUE INDEX IF NOT EXISTS unique_active_room_order ON orders (room_id) WHERE status = 'active' AND room_id IS NOT NULL"
        ];

        if (!db.sqliteDb) {
            migrations.push(
                "ALTER TABLE order_items ADD CONSTRAINT unique_order_item UNIQUE (order_id, menu_item_id)",
                "ALTER TABLE tables DROP CONSTRAINT IF EXISTS tables_hotel_id_table_number_key",
                "ALTER TABLE tables ADD CONSTRAINT tables_hotel_id_floor_table_number_key UNIQUE (hotel_id, floor, table_number)"
            );
        }

        for (const q of migrations) {
            try {
                await db.query(q);
            } catch (e) {
                // Ignore errors like "column already exists"
            }
        }

        if (!db.sqliteDb) {
            try {
                const hotelMenusPg = await db.query(`
                    SELECT DISTINCT hotel_id, COALESCE(menu_number, 1) as menu_num 
                    FROM menu_items 
                    WHERE (is_deleted = 0 OR is_deleted IS FALSE)
                `);
                for (const hm of hotelMenusPg.rows) {
                    const activeItems = await db.query(`
                        SELECT id, item_number 
                        FROM menu_items 
                        WHERE hotel_id = $1 AND COALESCE(menu_number, 1) = $2 AND (is_deleted = 0 OR is_deleted IS FALSE)
                        ORDER BY 
                          CASE WHEN item_number IS NOT NULL AND item_number > 0 THEN item_number ELSE 999999 END ASC,
                          id ASC
                    `, [hm.hotel_id, hm.menu_num]);

                    for (let i = 0; i < activeItems.rows.length; i++) {
                        const sequentialNum = i + 1;
                        if (activeItems.rows[i].item_number !== sequentialNum) {
                            await db.query("UPDATE menu_items SET item_number = $1 WHERE id = $2", [sequentialNum, activeItems.rows[i].id]);
                        }
                    }
                }
                await db.query("UPDATE menu_items SET item_number = NULL WHERE is_deleted = 1 OR is_deleted IS TRUE");
            } catch (pgErr) {
                console.error('[MIGRATION] PG menu renumber error:', pgErr.message);
            }

            try {
                await db.query(`
                    WITH numbered AS (
                        SELECT b.id, 
                               ROW_NUMBER() OVER (
                                   PARTITION BY COALESCE(t.hotel_id, r.hotel_id, 1), DATE(b.created_at) 
                                   ORDER BY b.created_at ASC, b.id ASC
                               ) as daily_no
                        FROM bills b
                        LEFT JOIN orders o ON b.order_id = o.id
                        LEFT JOIN tables t ON o.table_id = t.id
                        LEFT JOIN rooms r ON o.room_id = r.id
                    )
                    UPDATE bills 
                    SET bill_number = numbered.daily_no
                    FROM numbered
                    WHERE bills.id = numbered.id AND (bills.bill_number IS NULL OR bills.bill_number = 0)
                `);
            } catch (pgBillErr) {
                console.warn('[MIGRATION] PG bills daily bill_number backfill error:', pgBillErr.message);
            }
        }

        // 5. Special SQLite Migration for ensuring ALL columns, legacy constraints & defaults
        if (db.sqliteDb) {
            try {
                db.sqliteDb.exec(`
                    CREATE TABLE IF NOT EXISTS cancelled_order_items (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        hotel_id INTEGER,
                        order_id INTEGER NOT NULL,
                        table_id INTEGER NOT NULL,
                        order_item_id INTEGER,
                        menu_item_id INTEGER,
                        item_number INTEGER,
                        item_name TEXT NOT NULL,
                        marathi_name TEXT,
                        cancelled_quantity INTEGER NOT NULL,
                        original_quantity INTEGER DEFAULT 0,
                        cancellation_details TEXT,
                        kot_was_printed BOOLEAN DEFAULT 0,
                        kot_printed_count INTEGER DEFAULT 0,
                        kot_printed_quantity INTEGER DEFAULT 0,
                        last_kot_printed_at TIMESTAMP,
                        cancelled_by TEXT,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )
                `);
                db.sqliteDb.exec(`
                    CREATE TABLE IF NOT EXISTS section_menus (
                        id INTEGER PRIMARY KEY AUTOINCREMENT, 
                        hotel_id INTEGER, 
                        section_name TEXT NOT NULL, 
                        menu_number INTEGER DEFAULT 1, 
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP, 
                        UNIQUE (hotel_id, section_name)
                    )
                `);
                db.sqliteDb.exec(`
                    CREATE TABLE IF NOT EXISTS cancelled_order_items (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        hotel_id INTEGER,
                        order_id INTEGER NOT NULL,
                        table_id INTEGER NOT NULL,
                        order_item_id INTEGER,
                        menu_item_id INTEGER,
                        item_number INTEGER,
                        item_name TEXT NOT NULL,
                        marathi_name TEXT,
                        cancelled_quantity INTEGER NOT NULL,
                        original_quantity INTEGER DEFAULT 0,
                        cancellation_details TEXT,
                        kot_was_printed BOOLEAN DEFAULT 0,
                        kot_printed_count INTEGER DEFAULT 0,
                        kot_printed_quantity INTEGER DEFAULT 0,
                        last_kot_printed_at TIMESTAMP,
                        cancelled_by TEXT,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )
                `);
                db.sqliteDb.exec(`
                    CREATE TABLE IF NOT EXISTS hotel_menus (
                        id INTEGER PRIMARY KEY AUTOINCREMENT, 
                        hotel_id INTEGER, 
                        menu_number INTEGER NOT NULL, 
                        name TEXT NOT NULL, 
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP, 
                        UNIQUE (hotel_id, menu_number)
                    )
                `);
                db.sqliteDb.exec(`
                    CREATE TABLE IF NOT EXISTS cancelled_order_items (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        hotel_id INTEGER,
                        order_id INTEGER NOT NULL,
                        table_id INTEGER NOT NULL,
                        order_item_id INTEGER,
                        menu_item_id INTEGER,
                        item_number INTEGER,
                        item_name TEXT NOT NULL,
                        marathi_name TEXT,
                        cancelled_quantity INTEGER NOT NULL,
                        original_quantity INTEGER DEFAULT 0,
                        cancellation_details TEXT,
                        kot_was_printed BOOLEAN DEFAULT 0,
                        kot_printed_count INTEGER DEFAULT 0,
                        kot_printed_quantity INTEGER DEFAULT 0,
                        last_kot_printed_at TIMESTAMP,
                        cancelled_by TEXT,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )
                `);
                db.sqliteDb.exec(`
                    CREATE TABLE IF NOT EXISTS table_sections (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        hotel_id INTEGER,
                        section_name TEXT NOT NULL,
                        sort_order INTEGER,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                        UNIQUE (hotel_id, section_name)
                    )
                `);
                db.sqliteDb.exec(`
                    CREATE TABLE IF NOT EXISTS cancelled_order_items (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        hotel_id INTEGER,
                        order_id INTEGER NOT NULL,
                        table_id INTEGER NOT NULL,
                        order_item_id INTEGER,
                        menu_item_id INTEGER,
                        item_number INTEGER,
                        item_name TEXT NOT NULL,
                        marathi_name TEXT,
                        cancelled_quantity INTEGER NOT NULL,
                        original_quantity INTEGER DEFAULT 0,
                        cancellation_details TEXT,
                        kot_was_printed BOOLEAN DEFAULT 0,
                        kot_printed_count INTEGER DEFAULT 0,
                        kot_printed_quantity INTEGER DEFAULT 0,
                        last_kot_printed_at TIMESTAMP,
                        cancelled_by TEXT,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )
                `);
                db.sqliteDb.exec(`
                    CREATE TABLE IF NOT EXISTS kot_logs (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        hotel_id INTEGER,
                        order_id INTEGER,
                        kot_number INTEGER NOT NULL,
                        kot_date TEXT NOT NULL,
                        table_name TEXT,
                        waiter_name TEXT,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )
                `);

                // Comprehensive table -> required columns audit for any legacy DB upgrade
                const sqliteRequiredColumns = {
                    users: [
                        ['role', "TEXT DEFAULT 'owner'"],
                        ['hotel_id', 'INTEGER'],
                        ['app_language', "TEXT DEFAULT 'en'"],
                        ['menu_language', 'TEXT'],
                        ['print_lang_kot', "TEXT DEFAULT 'en'"],
                        ['print_lang_bill', "TEXT DEFAULT 'en'"],
                        ['can_settle_bill', 'BOOLEAN DEFAULT 0']
                    ],
                    hotels: [
                        ['owner_id', 'INTEGER'],
                        ['phone', 'TEXT'],
                        ['location', 'TEXT'],
                        ['logo_url', 'TEXT'],
                        ['upi_id', 'TEXT'],
                        ['subscription_amount', 'NUMERIC DEFAULT 0'],
                        ['subscription_valid_until', 'TIMESTAMP'],
                        ['gst_percentage', 'NUMERIC DEFAULT 5'],
                        ['cgst_percentage', 'NUMERIC DEFAULT 0'],
                        ['sgst_percentage', 'NUMERIC DEFAULT 0'],
                        ['is_service_stopped', 'BOOLEAN DEFAULT 0'],
                        ['printer_size', "TEXT DEFAULT '80mm'"],
                        ['billing_method', "TEXT DEFAULT 'qz'"],
                        ['fssai_number', 'TEXT'],
                        ['email', 'TEXT'],
                        ['allow_negative_stock', 'BOOLEAN DEFAULT 0']
                    ],
                    categories: [
                        ['hotel_id', 'INTEGER'],
                        ['marathi_name', 'TEXT'],
                        ['is_deleted', 'BOOLEAN DEFAULT 0'],
                        ['menu_number', 'INTEGER DEFAULT 1']
                    ],
                    menu_items: [
                        ['hotel_id', 'INTEGER'],
                        ['master_id', 'INTEGER'],
                        ['category_id', 'INTEGER'],
                        ['price', 'NUMERIC DEFAULT 0'],
                        ['description', 'TEXT'],
                        ['is_available', 'BOOLEAN DEFAULT 1'],
                        ['marathi_name', 'TEXT'],
                        ['is_deleted', 'BOOLEAN DEFAULT 0'],
                        ['lang', "TEXT DEFAULT 'en'"],
                        ['is_pinned', 'BOOLEAN DEFAULT 0'],
                        ['menu_number', 'INTEGER DEFAULT 1'],
                        ['item_number', 'INTEGER']
                    ],
                    rooms: [
                        ['hotel_id', 'INTEGER'],
                        ['room_name', 'TEXT'],
                        ['floor', "TEXT DEFAULT 'Floor 1'"],
                        ['status', "TEXT DEFAULT 'available'"],
                        ['guest_name', 'TEXT'],
                        ['guest_phone', 'TEXT'],
                        ['booking_days', 'INTEGER'],
                        ['total_cost', 'NUMERIC'],
                        ['check_in_date', 'TIMESTAMP']
                    ],
                    tables: [
                        ['hotel_id', 'INTEGER'],
                        ['capacity', 'INTEGER DEFAULT 4'],
                        ['status', "TEXT DEFAULT 'available'"],
                        ['floor', "TEXT DEFAULT 'Floor 1'"],
                        ['menu_number', 'INTEGER DEFAULT 1']
                    ],
                    orders: [
                        ['table_id', 'INTEGER'],
                        ['room_id', 'INTEGER'],
                        ['status', "TEXT DEFAULT 'active'"],
                        ['owner_message', 'TEXT'],
                        ['guest_note', 'TEXT'],
                        ['is_delivered', 'BOOLEAN DEFAULT 0'],
                        ['source', "TEXT DEFAULT 'admin'"],
                        ['is_prepared', 'BOOLEAN DEFAULT 0'],
                        ['waiter_name', 'TEXT'],
                        ['kot_sent_at', 'TIMESTAMP'],
                        ['kot_number', 'INTEGER']
                    ],
                    bills: [
                        ['order_id', 'INTEGER'],
                        ['total_amount', 'NUMERIC DEFAULT 0'],
                        ['gst', 'NUMERIC DEFAULT 0'],
                        ['cgst', 'NUMERIC DEFAULT 0'],
                        ['sgst', 'NUMERIC DEFAULT 0'],
                        ['round_off', 'NUMERIC DEFAULT 0'],
                        ['final_amount', 'NUMERIC DEFAULT 0'],
                        ['discount_percentage', 'NUMERIC DEFAULT 0'],
                        ['discount_type', "TEXT DEFAULT 'percentage'"],
                        ['discount_amount', 'NUMERIC DEFAULT 0'],
                        ['cash_amount', 'NUMERIC DEFAULT 0'],
                        ['online_amount', 'NUMERIC DEFAULT 0'],
                        ['is_paid', 'BOOLEAN DEFAULT 0'],
                        ['payment_method', 'TEXT'],
                        ['notes', "TEXT DEFAULT ''"],
                        ['bill_number', 'INTEGER']
                    ],
                    order_items: [
                        ['order_id', 'INTEGER'],
                        ['menu_item_id', 'INTEGER'],
                        ['quantity', 'INTEGER DEFAULT 1'],
                        ['printed_quantity', 'INTEGER DEFAULT 0'],
                        ['max_quantity', 'INTEGER DEFAULT 0'],
                        ['is_manual', 'BOOLEAN DEFAULT 0'],
                        ['custom_name', 'TEXT'],
                        ['custom_price', 'NUMERIC'],
                        ['notes', "TEXT DEFAULT ''"],
                        ['sequence', 'INTEGER DEFAULT 0']
                    ],
                    credits: [
                        ['hotel_id', 'INTEGER'],
                        ['bill_id', 'INTEGER'],
                        ['party_type', "TEXT DEFAULT 'customer'"],
                        ['vendor_id', 'INTEGER'],
                        ['customer_name', 'TEXT'],
                        ['customer_phone', 'TEXT'],
                        ['amount', 'NUMERIC DEFAULT 0'],
                        ['paid_amount', 'NUMERIC DEFAULT 0'],
                        ['status', "TEXT DEFAULT 'pending'"],
                        ['settled_at', 'TIMESTAMP'],
                        ['settlement_payment_method', 'TEXT'],
                        ['updated_at', 'TIMESTAMP']
                    ],
                    expenses: [
                        ['hotel_id', 'INTEGER'],
                        ['title', "TEXT DEFAULT ''"],
                        ['description', 'TEXT'],
                        ['amount', 'NUMERIC DEFAULT 0'],
                        ['expense_date', 'TIMESTAMP'],
                        ['category', "TEXT DEFAULT 'General'"],
                        ['payment_method', "TEXT DEFAULT 'Cash'"],
                        ['created_by', 'TEXT'],
                        ['expense_type', "TEXT DEFAULT 'general'"],
                        ['vendor_id', 'INTEGER'],
                        ['vendor_name', 'TEXT'],
                        ['vendor_phone', 'TEXT'],
                        ['staff_name', 'TEXT'],
                        ['salary_month', 'TEXT']
                    ],
                    cancelled_orders: [
                        ['hotel_id', 'INTEGER'],
                        ['order_number', 'TEXT'],
                        ['table_id', 'INTEGER'],
                        ['table_number', 'TEXT'],
                        ['floor', 'TEXT'],
                        ['cancel_date', 'TIMESTAMP'],
                        ['cancelled_by', 'TEXT'],
                        ['items_json', 'TEXT'],
                        ['total_quantity', 'INTEGER DEFAULT 0'],
                        ['total_amount', 'NUMERIC DEFAULT 0'],
                        ['cancellation_reason', 'TEXT'],
                        ['kot_status', "TEXT DEFAULT 'Not Printed'"],
                        ['billing_status', "TEXT DEFAULT 'Not Settled'"],
                        ['cancellation_type', "TEXT DEFAULT 'full_order'"]
                    ],
                    cancelled_order_items: [
                        ['kot_printed_quantity', 'INTEGER DEFAULT 0']
                    ],
                    table_sections: [
                        ['sort_order', 'INTEGER']
                    ]
                };

                for (const [tableName, requiredCols] of Object.entries(sqliteRequiredColumns)) {
                    const existingCols = db.sqliteDb.prepare(`PRAGMA table_info(${tableName})`).all().map(c => c.name);
                    if (existingCols.length === 0) continue;
                    for (const [colName, colDef] of requiredCols) {
                        if (!existingCols.includes(colName)) {
                            db.sqliteDb.exec(`
                    CREATE TABLE IF NOT EXISTS cancelled_order_items (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        hotel_id INTEGER,
                        order_id INTEGER NOT NULL,
                        table_id INTEGER NOT NULL,
                        order_item_id INTEGER,
                        menu_item_id INTEGER,
                        item_number INTEGER,
                        item_name TEXT NOT NULL,
                        marathi_name TEXT,
                        cancelled_quantity INTEGER NOT NULL,
                        original_quantity INTEGER DEFAULT 0,
                        cancellation_details TEXT,
                        kot_was_printed BOOLEAN DEFAULT 0,
                        kot_printed_count INTEGER DEFAULT 0,
                        kot_printed_quantity INTEGER DEFAULT 0,
                        last_kot_printed_at TIMESTAMP,
                        cancelled_by TEXT,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )
                `);
                db.sqliteDb.exec(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${colDef}`);
                            console.log(`[MIGRATION] Added ${colName} column to ${tableName}`);
                        }
                    }
                }

                // Upgrade legacy `tables` UNIQUE (hotel_id, table_number) -> UNIQUE (hotel_id, floor, table_number)
                try {
                    const tablesMeta = db.sqliteDb.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='tables'").get();
                    const rawTablesSql = (tablesMeta?.sql || '').replace(/\s+/g, ' ');
                    if (
                        rawTablesSql &&
                        /unique\s*\(\s*hotel_id\s*,\s*table_number\s*\)/i.test(rawTablesSql) &&
                        !/hotel_id\s*,\s*floor\s*,\s*table_number/i.test(rawTablesSql)
                    ) {
                        console.log('[MIGRATION] Rebuilding legacy tables schema to allow same table numbers across floors...');
                        db.sqliteDb.exec('PRAGMA foreign_keys = OFF');
                        db.sqliteDb.exec('BEGIN TRANSACTION');
                        db.sqliteDb.exec('DROP TABLE IF EXISTS tables_new');
                        db.sqliteDb.exec(`
                    CREATE TABLE IF NOT EXISTS cancelled_order_items (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        hotel_id INTEGER,
                        order_id INTEGER NOT NULL,
                        table_id INTEGER NOT NULL,
                        order_item_id INTEGER,
                        menu_item_id INTEGER,
                        item_number INTEGER,
                        item_name TEXT NOT NULL,
                        marathi_name TEXT,
                        cancelled_quantity INTEGER NOT NULL,
                        original_quantity INTEGER DEFAULT 0,
                        cancellation_details TEXT,
                        kot_was_printed BOOLEAN DEFAULT 0,
                        kot_printed_count INTEGER DEFAULT 0,
                        kot_printed_quantity INTEGER DEFAULT 0,
                        last_kot_printed_at TIMESTAMP,
                        cancelled_by TEXT,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )
                `);
                db.sqliteDb.exec(`
                            CREATE TABLE tables_new (
                                id INTEGER PRIMARY KEY AUTOINCREMENT,
                                hotel_id INTEGER REFERENCES hotels(id) ON DELETE CASCADE,
                                table_number TEXT NOT NULL,
                                capacity INTEGER DEFAULT 4,
                                status TEXT DEFAULT 'available',
                                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                                floor TEXT DEFAULT 'Floor 1',
                                menu_number INTEGER DEFAULT 1,
                                UNIQUE (hotel_id, floor, table_number)
                            )
                        `);
                        db.sqliteDb.exec(`
                    CREATE TABLE IF NOT EXISTS cancelled_order_items (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        hotel_id INTEGER,
                        order_id INTEGER NOT NULL,
                        table_id INTEGER NOT NULL,
                        order_item_id INTEGER,
                        menu_item_id INTEGER,
                        item_number INTEGER,
                        item_name TEXT NOT NULL,
                        marathi_name TEXT,
                        cancelled_quantity INTEGER NOT NULL,
                        original_quantity INTEGER DEFAULT 0,
                        cancellation_details TEXT,
                        kot_was_printed BOOLEAN DEFAULT 0,
                        kot_printed_count INTEGER DEFAULT 0,
                        kot_printed_quantity INTEGER DEFAULT 0,
                        last_kot_printed_at TIMESTAMP,
                        cancelled_by TEXT,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )
                `);
                db.sqliteDb.exec(`
                            INSERT INTO tables_new (id, hotel_id, table_number, capacity, status, created_at, floor, menu_number)
                            SELECT id, hotel_id, table_number, COALESCE(capacity, 4), COALESCE(status, 'available'), created_at, COALESCE(NULLIF(floor, ''), 'Floor 1'), COALESCE(menu_number, 1)
                            FROM tables
                        `);
                        db.sqliteDb.exec('DROP TABLE tables');
                        db.sqliteDb.exec('ALTER TABLE tables_new RENAME TO tables');
                        db.sqliteDb.exec('CREATE INDEX IF NOT EXISTS idx_tables_hotel_id ON tables(hotel_id)');
                        db.sqliteDb.exec('COMMIT');
                        db.sqliteDb.exec('PRAGMA foreign_keys = ON');
                    }
                } catch (tableRebuildErr) {
                    try { db.sqliteDb.exec('ROLLBACK'); } catch (_) {}
                    db.sqliteDb.exec('PRAGMA foreign_keys = ON');
                    console.warn('[MIGRATION] Tables constraint upgrade note:', tableRebuildErr.message);
                }

                // Normalize legacy NULL values on newly added columns so WHERE clauses match cleanly
                try {
                    db.sqliteDb.exec(`
                    CREATE TABLE IF NOT EXISTS cancelled_order_items (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        hotel_id INTEGER,
                        order_id INTEGER NOT NULL,
                        table_id INTEGER NOT NULL,
                        order_item_id INTEGER,
                        menu_item_id INTEGER,
                        item_number INTEGER,
                        item_name TEXT NOT NULL,
                        marathi_name TEXT,
                        cancelled_quantity INTEGER NOT NULL,
                        original_quantity INTEGER DEFAULT 0,
                        cancellation_details TEXT,
                        kot_was_printed BOOLEAN DEFAULT 0,
                        kot_printed_count INTEGER DEFAULT 0,
                        kot_printed_quantity INTEGER DEFAULT 0,
                        last_kot_printed_at TIMESTAMP,
                        cancelled_by TEXT,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )
                `);
                db.sqliteDb.exec(`
                        UPDATE categories SET is_deleted = 0 WHERE is_deleted IS NULL;
                        UPDATE categories SET menu_number = 1 WHERE menu_number IS NULL;
                        UPDATE menu_items SET is_deleted = 0 WHERE is_deleted IS NULL;
                        UPDATE menu_items SET menu_number = 1 WHERE menu_number IS NULL;
                        UPDATE menu_items SET is_available = 1 WHERE is_available IS NULL;
                        UPDATE menu_items SET is_pinned = 0 WHERE is_pinned IS NULL;
                        UPDATE menu_items SET hotel_id = (SELECT hotel_id FROM categories WHERE categories.id = menu_items.category_id) WHERE hotel_id IS NULL;
                        UPDATE menu_items SET hotel_id = (SELECT id FROM hotels ORDER BY id ASC LIMIT 1) WHERE hotel_id IS NULL;
                        UPDATE categories SET hotel_id = (SELECT id FROM hotels ORDER BY id ASC LIMIT 1) WHERE hotel_id IS NULL;
                        UPDATE tables SET floor = 'Floor 1' WHERE floor IS NULL OR floor = '';
                        UPDATE tables SET menu_number = 1 WHERE menu_number IS NULL;
                        UPDATE tables SET capacity = 4 WHERE capacity IS NULL;
                        UPDATE tables SET status = 'available' WHERE status IS NULL;
                        UPDATE users SET app_language = 'en' WHERE app_language IS NULL;
                        UPDATE users SET print_lang_kot = 'en' WHERE print_lang_kot IS NULL;
                        UPDATE users SET print_lang_bill = 'en' WHERE print_lang_bill IS NULL;
                        UPDATE users SET can_settle_bill = 0 WHERE can_settle_bill IS NULL;
                        UPDATE bills SET cgst = 0 WHERE cgst IS NULL;
                        UPDATE bills SET sgst = 0 WHERE sgst IS NULL;
                        UPDATE bills SET round_off = 0 WHERE round_off IS NULL;
                        UPDATE bills SET discount_type = 'percentage' WHERE discount_type IS NULL;
                        UPDATE bills SET discount_amount = 0 WHERE discount_amount IS NULL;
                        UPDATE bills SET notes = '' WHERE notes IS NULL;
                        UPDATE order_items SET printed_quantity = 0 WHERE printed_quantity IS NULL;
                        UPDATE order_items SET max_quantity = quantity WHERE max_quantity IS NULL OR max_quantity = 0;
                        UPDATE order_items SET notes = '' WHERE notes IS NULL;
                        UPDATE order_items SET is_manual = 0 WHERE is_manual IS NULL;
                        UPDATE credits SET paid_amount = 0 WHERE paid_amount IS NULL;
                        UPDATE expenses SET expense_type = 'general' WHERE expense_type IS NULL;
                    `);
                    const hotelCols = db.sqliteDb.prepare("PRAGMA table_info(hotels)").all().map(c => c.name);
                    if (hotelCols.includes('address')) {
                        db.sqliteDb.exec("UPDATE hotels SET location = address WHERE (location IS NULL OR location = '') AND address IS NOT NULL");
                    }
                } catch (normErr) {
                    console.warn('[MIGRATION] Legacy NULL normalization note:', normErr.message);
                }
                try {
                    db.sqliteDb.exec(`
                    CREATE TABLE IF NOT EXISTS cancelled_order_items (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        hotel_id INTEGER,
                        order_id INTEGER NOT NULL,
                        table_id INTEGER NOT NULL,
                        order_item_id INTEGER,
                        menu_item_id INTEGER,
                        item_number INTEGER,
                        item_name TEXT NOT NULL,
                        marathi_name TEXT,
                        cancelled_quantity INTEGER NOT NULL,
                        original_quantity INTEGER DEFAULT 0,
                        cancellation_details TEXT,
                        kot_was_printed BOOLEAN DEFAULT 0,
                        kot_printed_count INTEGER DEFAULT 0,
                        kot_printed_quantity INTEGER DEFAULT 0,
                        last_kot_printed_at TIMESTAMP,
                        cancelled_by TEXT,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    )
                `);
                db.sqliteDb.exec(`
                        UPDATE bills SET cash_amount = final_amount WHERE (cash_amount IS NULL OR cash_amount = 0) AND (online_amount IS NULL OR online_amount = 0) AND LOWER(payment_method) = 'cash';
                        UPDATE bills SET online_amount = final_amount WHERE (cash_amount IS NULL OR cash_amount = 0) AND (online_amount IS NULL OR online_amount = 0) AND LOWER(payment_method) IN ('upi', 'online', 'card');
                        UPDATE bills SET online_amount = CASE WHEN final_amount <= 0 THEN 0 WHEN cash_amount > final_amount THEN 0 ELSE ROUND(final_amount - cash_amount, 2) END, cash_amount = CASE WHEN final_amount <= 0 THEN 0 WHEN cash_amount > final_amount THEN final_amount ELSE cash_amount END WHERE LOWER(payment_method) = 'partial' AND ROUND(COALESCE(cash_amount, 0) + COALESCE(online_amount, 0), 2) != ROUND(final_amount, 2);
                    `);
                } catch (e) {
                    console.warn('[MIGRATION] Backfill bills cash/online note:', e.message);
                }

                // Daily contiguous numbering (1 to N) for bills per day per hotel
                try {
                    const unnumberedBills = db.sqliteDb.prepare(`
                        SELECT b.id, b.created_at, COALESCE(t.hotel_id, r.hotel_id, 1) as hotel_id
                        FROM bills b
                        LEFT JOIN orders o ON b.order_id = o.id
                        LEFT JOIN tables t ON o.table_id = t.id
                        LEFT JOIN rooms r ON o.room_id = r.id
                        WHERE b.bill_number IS NULL OR b.bill_number = 0
                        ORDER BY b.created_at ASC, b.id ASC
                    `).all();

                    if (unnumberedBills.length > 0) {
                        const existingBills = db.sqliteDb.prepare(`
                            SELECT b.id, b.created_at, b.bill_number, COALESCE(t.hotel_id, r.hotel_id, 1) as hotel_id
                            FROM bills b
                            LEFT JOIN orders o ON b.order_id = o.id
                            LEFT JOIN tables t ON o.table_id = t.id
                            LEFT JOIN rooms r ON o.room_id = r.id
                            WHERE b.bill_number IS NOT NULL AND b.bill_number > 0
                        `).all();

                        const dailyCounters = {};
                        for (const eb of existingBills) {
                            let dateKey = 'unknown';
                            if (eb.created_at) {
                                const d = new Date(eb.created_at);
                                if (!isNaN(d.getTime())) {
                                    dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                                }
                            }
                            const groupKey = `${eb.hotel_id}_${dateKey}`;
                            if (!dailyCounters[groupKey] || eb.bill_number > dailyCounters[groupKey]) {
                                dailyCounters[groupKey] = eb.bill_number;
                            }
                        }

                        const updateBillNumStmt = db.sqliteDb.prepare("UPDATE bills SET bill_number = ? WHERE id = ?");
                        for (const b of unnumberedBills) {
                            let dateKey = 'unknown';
                            if (b.created_at) {
                                const d = new Date(b.created_at);
                                if (!isNaN(d.getTime())) {
                                    dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                                }
                            }
                            const groupKey = `${b.hotel_id}_${dateKey}`;
                            dailyCounters[groupKey] = (dailyCounters[groupKey] || 0) + 1;
                            updateBillNumStmt.run(dailyCounters[groupKey], b.id);
                        }
                        console.log(`[MIGRATION] Backfilled daily bill_number for ${unnumberedBills.length} bills.`);
                    }
                } catch (e) {
                    console.warn('[MIGRATION] Backfill daily bill_number note:', e.message);
                }

                // Renumber all active menu items sequentially (1 to N) per hotel and menu
                // This eliminates gaps and cleans up jump numbers like 270, 363, 411
                const hotelMenus = db.sqliteDb.prepare(`
                    SELECT DISTINCT hotel_id, COALESCE(menu_number, 1) as menu_num 
                    FROM menu_items 
                    WHERE (is_deleted = 0 OR is_deleted IS FALSE OR is_deleted IS NULL)
                `).all();

                const updateItemNumStmt = db.sqliteDb.prepare("UPDATE menu_items SET item_number = ? WHERE id = ?");
                for (const hm of hotelMenus) {
                    const activeItems = hm.hotel_id !== null && hm.hotel_id !== undefined
                      ? db.sqliteDb.prepare(`
                          SELECT id, item_number 
                          FROM menu_items 
                          WHERE hotel_id = ? AND COALESCE(menu_number, 1) = ? AND (is_deleted = 0 OR is_deleted IS FALSE OR is_deleted IS NULL)
                          ORDER BY 
                            CASE WHEN item_number IS NOT NULL AND item_number > 0 THEN item_number ELSE 999999 END ASC,
                            id ASC
                        `).all(hm.hotel_id, hm.menu_num)
                      : db.sqliteDb.prepare(`
                          SELECT id, item_number 
                          FROM menu_items 
                          WHERE hotel_id IS NULL AND COALESCE(menu_number, 1) = ? AND (is_deleted = 0 OR is_deleted IS FALSE OR is_deleted IS NULL)
                          ORDER BY 
                            CASE WHEN item_number IS NOT NULL AND item_number > 0 THEN item_number ELSE 999999 END ASC,
                            id ASC
                        `).all(hm.menu_num);

                    activeItems.forEach((item, index) => {
                        const sequentialNum = index + 1;
                        if (item.item_number !== sequentialNum) {
                            updateItemNumStmt.run(sequentialNum, item.id);
                        }
                    });
                    console.log(`[MIGRATION] Contiguously numbered ${activeItems.length} active menu items (1 to ${activeItems.length}) for hotel ${hm.hotel_id || 'DEFAULT'}, menu ${hm.menu_num}.`);
                }

                // Clear item_number for deleted items so they do not hold numbers
                db.sqliteDb.exec("UPDATE menu_items SET item_number = NULL WHERE is_deleted = 1 OR is_deleted IS TRUE");

                // Ensure all menu item names are stored in capital letters (uppercase)
                db.sqliteDb.exec("UPDATE menu_items SET name = UPPER(name) WHERE name IS NOT NULL");

                // Backfill sequence for order_items if 0 or null
                db.sqliteDb.exec("UPDATE order_items SET sequence = id WHERE sequence IS NULL OR sequence = 0");

                // Backfill table_sections in true initial table creation order (MIN(id))
                try {
                    const existingSections = db.sqliteDb.prepare(`
                        SELECT hotel_id, COALESCE(NULLIF(floor, ''), 'Floor 1') as section_name
                        FROM tables
                        WHERE COALESCE(NULLIF(floor, ''), 'Floor 1') != 'Counter'
                        GROUP BY hotel_id, COALESCE(NULLIF(floor, ''), 'Floor 1')
                        ORDER BY MIN(id) ASC
                    `).all();
                    const insertSecStmt = db.sqliteDb.prepare(
                        "INSERT OR IGNORE INTO table_sections (hotel_id, section_name) VALUES (?, ?)"
                    );
                    for (const sec of existingSections) {
                        insertSecStmt.run(sec.hotel_id, sec.section_name);
                    }
                    db.sqliteDb.exec("UPDATE table_sections SET sort_order = id WHERE sort_order IS NULL");
                } catch (secErr) {
                    console.warn('[MIGRATION] Backfill table_sections note:', secErr.message);
                }
            } catch (e) {
                console.error('[MIGRATION] SQLite ensure column error:', e.message);
            }
        }

        console.log('[MIGRATION] Database schema is up to date.');
    } catch (err) {
        console.error('[MIGRATION] Schema sync failed:', err.message);
    }
};

module.exports = { syncSchema };
