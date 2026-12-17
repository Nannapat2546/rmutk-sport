const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const Tesseract = require('tesseract.js');

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

app.get('/', (req, res) => {
  res.send('RMUTK Sport API is running on Render!');
});

// 🌟 API Ping สำหรับ UptimeRobot ปลุกเซิร์ฟเวอร์
app.get('/api/ping', (req, res) => {
  res.status(200).json({ status: 'ok', message: 'Server is awake' });
});

if (!process.env.DATABASE_URL) {
  console.warn('⚠️ ยังไม่ได้ตั้งค่า Environment Variable: DATABASE_URL');
}

// 🌟 เชื่อมต่อผ่าน DATABASE_URL ใน Environment Variable (ไม่ฝังรหัสผ่านในโค้ด)
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 15,
  min: 2,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

// เพิ่มเฉพาะคอลัมน์เสริมที่ API เดิมใช้ (แจ้งเตือนอีเมล + จำนวนวันยืมสูงสุด)
const initDB = async () => {
  try {
    await pool.query(`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS last_notified_date TIMESTAMPTZ;`);
    await pool.query(`ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS max_borrow_days INT DEFAULT 7;`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS teachers (
        id SERIAL PRIMARY KEY,
        account_id INT REFERENCES accounts(id) ON DELETE CASCADE,
        teacher_id VARCHAR(50),
        full_name VARCHAR(200) NOT NULL,
        faculty VARCHAR(150),
        department VARCHAR(150),
        phone VARCHAR(20),
        profile_image TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('✅ Database schema verified.');
  } catch (err) {
    console.error('DB Init Error:', err.message);
  }
};
initDB();

const GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbz5FDJ9vZxrQYUaktbWTcGUHOEBzkuS8JwnkYCsG5qT2xaGBBWTWUIK5qcpLD3sEIaK/exec';

const otpStorage = {};

// ===========================================================================
// หมวดหมู่อุปกรณ์ (equipment_categories)
// ===========================================================================
app.get('/api/categories', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM equipment_categories ORDER BY created_at ASC');
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Get Categories Error:', error.message);
    res.status(500).json({ message: 'ดึงข้อมูลหมวดหมู่ไม่สำเร็จ' });
  }
});

app.post('/api/categories', async (req, res) => {
  const name = (req.body.name || '').trim();
  if (!name) return res.status(400).json({ message: 'กรุณาระบุชื่อหมวดหมู่' });
  try {
    const result = await pool.query(
      'INSERT INTO equipment_categories (name) VALUES ($1) RETURNING *',
      [name]
    );
    res.status(201).json({ message: 'เพิ่มหมวดหมู่สำเร็จ', data: result.rows[0] });
  } catch (error) {
    console.error('Create Category Error:', error.message);
    res.status(500).json({ message: 'ชื่อหมวดหมู่อาจซ้ำ หรือเกิดข้อผิดพลาด' });
  }
});

app.delete('/api/categories/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM equipment_categories WHERE id = $1', [req.params.id]);
    res.status(200).json({ message: 'ลบหมวดหมู่สำเร็จ' });
  } catch (error) {
    console.error('Delete Category Error:', error.message);
    res.status(500).json({ message: 'ไม่สามารถลบได้ เนื่องจากอาจมีอุปกรณ์ใช้งานหมวดหมู่นี้อยู่' });
  }
});

// ===========================================================================
// คลังอุปกรณ์ (inventory)
// หมายเหตุ: ในโครงสร้างใหม่ inventory.stock คือจำนวนพร้อมยืมจริง
// และ inventory.damaged_stock คือจำนวนที่ชำรุด
// ===========================================================================
app.get('/api/inventory', async (req, res) => {
  try {
    const query = `
      SELECT
        i.id,
        i.equipment_code,
        i.item_name,
        i.image_url,
        c.name AS category_name,
        i.stock,
        i.stock AS available_qty,
        i.damaged_stock,
        i.status
      FROM inventory i
      LEFT JOIN equipment_categories c ON i.category_id = c.id
      WHERE (i.active = TRUE OR i.active IS NULL)
        AND i.deleted_at IS NULL
      ORDER BY i.item_name ASC
    `;
    const result = await pool.query(query);
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Get Inventory Error:', error.message);
    res.status(500).json({ message: 'ดึงข้อมูลคลังอุปกรณ์ไม่สำเร็จ' });
  }
});

app.post('/api/inventory', async (req, res) => {
  const { equipment_code, category_id, item_name, stock, status, image_url, last_changed_by } = req.body;
  const code = equipment_code && String(equipment_code).trim() !== '' ? String(equipment_code).trim() : null;
  const catId = category_id && String(category_id).trim() !== '' ? category_id : null;
  const parsedStock = Math.max(parseInt(stock, 10) || 0, 0);

  try {
    const query = `
      INSERT INTO inventory (equipment_code, category_id, item_name, stock, status, image_url, last_changed_by)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *
    `;
    const result = await pool.query(query, [
      code,
      catId,
      item_name,
      parsedStock,
      status || 'ใช้งาน',
      image_url || null,
      last_changed_by || null,
    ]);
    res.status(201).json({ message: 'เพิ่มอุปกรณ์ใหม่สำเร็จ', data: result.rows[0] });
  } catch (error) {
    console.error('Create Inventory Error:', error.message);
    res.status(500).json({ message: 'ไม่สามารถเพิ่มอุปกรณ์ได้ ชื่อหรือรหัสอาจซ้ำ' });
  }
});

app.delete('/api/inventory/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM inventory WHERE id = $1', [req.params.id]);
    res.status(200).json({ message: 'ลบอุปกรณ์สำเร็จ' });
  } catch (error) {
    console.error('Delete Inventory Error:', error.message);
    res.status(500).json({ message: 'ลบอุปกรณ์ไม่สำเร็จ อาจมีรายการยืม-คืนค้างอยู่' });
  }
});

app.put('/api/inventory/:id', async (req, res) => {
  const { id } = req.params;
  const { equipment_code, category_id, item_name, stock, status, image_url, maintenance_note, last_changed_by } = req.body;
  const code = equipment_code && String(equipment_code).trim() !== '' ? String(equipment_code).trim() : null;
  const catId = category_id && String(category_id).trim() !== '' ? category_id : null;
  const parsedStock = Math.max(parseInt(stock, 10) || 0, 0);

  try {
    const query = `
      UPDATE inventory
      SET
        equipment_code = COALESCE($1, equipment_code),
        category_id = $2,
        item_name = $3,
        stock = $4,
        status = $5,
        image_url = $6,
        maintenance_note = COALESCE($7, maintenance_note),
        last_changed_by = COALESCE($8, last_changed_by),
        updated_at = now()
      WHERE id = $9
      RETURNING *
    `;
    const result = await pool.query(query, [
      code,
      catId,
      item_name,
      parsedStock,
      status || 'ใช้งาน',
      image_url || null,
      maintenance_note ?? null,
      last_changed_by || null,
      id,
    ]);
    if (result.rows.length === 0) return res.status(404).json({ message: 'ไม่พบอุปกรณ์นี้ในคลัง' });
    res.status(200).json({ message: 'อัปเดตข้อมูลอุปกรณ์เรียบร้อยแล้ว', data: result.rows[0] });
  } catch (error) {
    console.error('Update Inventory Error:', error.message);
    res.status(500).json({ message: 'ไม่สามารถอัปเดตข้อมูลได้ หรือชื่อ/รหัสอาจซ้ำ' });
  }
});

app.get('/api/inventory/manage', async (req, res) => {
  try {
    const query = `
      SELECT
        i.id,
        i.equipment_code,
        i.category_id,
        i.item_name,
        i.stock,
        i.status,
        i.image_url,
        i.maintenance_note,
        c.name AS category_name,
        COALESCE((
          SELECT SUM(GREATEST(t.qty - COALESCE((
            SELECT SUM(tr.return_qty)
            FROM transaction_returns tr
            WHERE tr.transaction_id = t.id
          ), 0), 0))
          FROM transactions t
          WHERE t.inventory_id = i.id AND t.status = 'กำลังยืม'
        ), 0)::INT AS borrowed_qty,
        i.damaged_stock AS broken_qty,
        i.stock AS available_qty,
        (
          i.stock + i.damaged_stock + COALESCE((
            SELECT SUM(GREATEST(t.qty - COALESCE((
              SELECT SUM(tr.return_qty)
              FROM transaction_returns tr
              WHERE tr.transaction_id = t.id
            ), 0), 0))
            FROM transactions t
            WHERE t.inventory_id = i.id AND t.status = 'กำลังยืม'
          ), 0)
        )::INT AS total_stock
      FROM inventory i
      LEFT JOIN equipment_categories c ON i.category_id = c.id
      WHERE (i.active = TRUE OR i.active IS NULL)
        AND i.deleted_at IS NULL
      ORDER BY i.created_at DESC
    `;
    const result = await pool.query(query);
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Manage Inventory Error:', error.message);
    res.status(500).json({ message: 'ดึงข้อมูลคลังอุปกรณ์ไม่สำเร็จ' });
  }
});

app.post('/api/inventory/:id/repair', async (req, res) => {
  const repairQtyInput = parseInt(req.body?.qty, 10);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const itemRes = await client.query(
      'SELECT id, damaged_stock FROM inventory WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );
    if (itemRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'ไม่พบอุปกรณ์ในคลัง' });
    }

    const damaged = parseInt(itemRes.rows[0].damaged_stock, 10) || 0;
    const toRepair = !isNaN(repairQtyInput) && repairQtyInput > 0
      ? Math.min(repairQtyInput, damaged)
      : damaged;

    if (toRepair <= 0) {
      await client.query('ROLLBACK');
      return res.status(200).json({ message: 'ไม่มียอดชำรุดค้างซ่อม' });
    }

    await client.query(
      `UPDATE inventory
       SET stock = stock + $1,
           damaged_stock = damaged_stock - $1,
           status = 'ใช้งาน',
           updated_at = now()
       WHERE id = $2`,
      [toRepair, req.params.id]
    );
    await client.query('COMMIT');
    res.status(200).json({ message: 'เคลียร์ยอดชำรุดสำเร็จ', repaired_qty: toRepair });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Repair Inventory Error:', error.message);
    res.status(500).json({ message: 'เกิดข้อผิดพลาดในการซ่อมแซม' });
  } finally {
    client.release();
  }
});

// ===========================================================================
// OTP & การสมัครสมาชิก
// ===========================================================================
app.post('/api/request-otp', async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const { type, studentId } = req.body;
  if (!email) return res.status(400).json({ message: 'กรุณาระบุอีเมล' });

  if (type === 'student') {
    if (!email.endsWith('@mail.rmutk.ac.th')) {
      return res.status(400).json({ message: 'นักศึกษาต้องใช้อีเมลของมหาวิทยาลัย (@mail.rmutk.ac.th) เท่านั้น' });
    }
    const emailPrefix = email.split('@')[0];
    if (studentId && emailPrefix !== String(studentId).trim()) {
      return res.status(400).json({ message: 'รหัสนักศึกษาไม่ตรงกับอีเมลที่ใช้งาน' });
    }
  }

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  otpStorage[email] = { otp, expires: Date.now() + 5 * 60000 };

  const emailHtmlTemplate = `
    <div style="font-family: 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; padding: 0; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.05);">
      <div style="background-color: #00A87E; padding: 24px; text-align: center;">
        <h1 style="color: #ffffff; margin: 0; font-size: 24px;">RMUTK Sports & Fitness</h1>
      </div>
      <div style="padding: 32px 24px;">
        <h2 style="color: #1f2937; margin-top: 0;">ยืนยันการสมัครสมาชิก</h2>
        <p style="color: #4b5563; font-size: 16px;">รหัสยืนยัน OTP ของคุณคือ</p>
        <div style="background-color: #f3f4f6; border-radius: 8px; padding: 24px; text-align: center; margin-bottom: 24px;">
          <div style="font-size: 42px; font-weight: bold; color: #1e3a8a; letter-spacing: 8px; margin: 0;">${otp}</div>
        </div>
      </div>
    </div>
  `;

  try {
    await fetch(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      body: JSON.stringify({
        to: email,
        subject: `รหัสยืนยัน OTP ของคุณคือ ${otp} RMUTK Sports`,
        html: emailHtmlTemplate,
      }),
    });
    console.log(`✅ ส่งอีเมลผ่าน Google Script สำเร็จไปที่: ${email}`);
    res.status(200).json({ message: 'ส่งรหัส otp ไปที่อีเมล โปรดตรวจสอบในกล่องจดหมายอีเมล' });
  } catch (error) {
    console.error(`❌ ส่งอีเมลล้มเหลว: ${error.message}`);
    res.status(500).json({ message: 'ระบบขัดข้อง ไม่สามารถส่งอีเมลได้ กรุณาลองใหม่' });
  }
});

app.post('/api/verify-otp', (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const { otp } = req.body;
  const storedOtpData = otpStorage[email];

  if (!storedOtpData) return res.status(400).json({ message: 'ไม่พบการขอ OTP หรือรหัสหมดอายุแล้ว' });
  if (storedOtpData.expires < Date.now()) {
    delete otpStorage[email];
    return res.status(400).json({ message: 'รหัส OTP หมดอายุแล้ว กรุณาขอใหม่' });
  }
  if (storedOtpData.otp !== otp) return res.status(400).json({ message: 'รหัส OTP ไม่ถูกต้อง' });

  res.status(200).json({ message: 'รหัส OTP ถูกต้อง' });
});

app.post('/api/register/student', async (req, res) => {
  const { studentId, name, faculty, major, phone, password, otp, profileImage } = req.body;
  const email = (req.body.email || '').trim().toLowerCase();
  const storedOtpData = otpStorage[email];

  if (!storedOtpData || storedOtpData.otp !== otp || storedOtpData.expires < Date.now()) {
    return res.status(400).json({ message: 'รหัส OTP ไม่ถูกต้อง หรือหมดอายุแล้ว' });
  }
  if (!/^[0-9]{12}$/.test(String(studentId || ''))) {
    return res.status(400).json({ message: 'รหัสนักศึกษาต้องเป็นตัวเลข 12 หลักเท่านั้น' });
  }

  try {
    delete otpStorage[email];
    const passwordHash = await bcrypt.hash(password, 10);
    const query = `
      WITH new_account AS (
        INSERT INTO accounts (account_type, email, password_hash, is_verified, can_borrow)
        VALUES ('student', $1, $2, TRUE, TRUE)
        RETURNING id
      )
      INSERT INTO students (account_id, student_id, full_name, faculty, major, phone, profile_image)
      SELECT id, $3, $4, $5, $6, $7, $8 FROM new_account
      RETURNING *;
    `;
    await pool.query(query, [email, passwordHash, studentId, name, faculty, major, phone, profileImage || null]);
    res.status(201).json({ message: 'สมัครสมาชิกนักศึกษาสำเร็จเรียบร้อย' });
  } catch (error) {
    console.error('Register Student Error:', error.message);
    res.status(500).json({ message: 'อีเมล/รหัส นศ. นี้ถูกใช้ไปแล้ว หรือไม่สามารถบันทึกได้' });
  }
});

app.post('/api/register/lecturer', async (req, res) => {
  const {
    lecturerId,
    teacher_id,
    name,
    full_name,
    faculty,
    major,
    department,
    phone,
    password,
    profileImage,
    profile_image,
  } = req.body;
  const email = (req.body.email || '').trim().toLowerCase();
  const cleanTeacherId = String(teacher_id || lecturerId || '').trim();
  const cleanFullName = String(full_name || name || '').trim();
  const cleanDepartment = department || major || null;
  const cleanAvatar = profile_image || profileImage || null;

  if (!email || !cleanTeacherId || !cleanFullName || !password) {
    return res.status(400).json({ message: 'กรุณากรอกข้อมูลและรหัสผ่านให้ครบถ้วน' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ message: 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const passwordHash = await bcrypt.hash(String(password), 10);

    const accRes = await client.query(
      `INSERT INTO accounts (account_type, email, password_hash, is_verified, can_borrow)
       VALUES ('teacher', $1, $2, TRUE, TRUE)
       RETURNING id, email, account_type`,
      [email, passwordHash]
    );
    const account = accRes.rows[0];

    const teacherRes = await client.query(
      `INSERT INTO teachers (account_id, teacher_id, full_name, faculty, department, phone, profile_image)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [account.id, cleanTeacherId, cleanFullName, faculty || null, cleanDepartment, phone || null, cleanAvatar]
    );

    await client.query('COMMIT');
    const profile = teacherRes.rows[0];

    res.status(201).json({
      message: 'สมัครสมาชิกอาจารย์สำเร็จเรียบร้อย',
      role: 'teacher',
      userData: {
        accountId: account.id,
        email: account.email,
        role: 'teacher',
        teacher_id: profile.teacher_id,
        full_name: profile.full_name,
        faculty: profile.faculty,
        department: profile.department,
        major: profile.department,
        phone: profile.phone,
        profile_image: profile.profile_image,
      },
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Register Lecturer Error:', error.message);
    res.status(500).json({ message: 'อีเมลหรือรหัสประจำตัวอาจารย์นี้ถูกใช้ไปแล้ว หรือไม่สามารถบันทึกได้' });
  } finally {
    client.release();
  }
});

app.post('/api/register/outsider', async (req, res) => {
  const { citizenId, name, phone, password, idCardImage, profileImage } = req.body;
  const email = (req.body.email || '').trim().toLowerCase();

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const query = `
      WITH new_account AS (
        INSERT INTO accounts (account_type, email, password_hash)
        VALUES ('external', $1, $2)
        RETURNING id
      )
      INSERT INTO externals (account_id, citizen_id, full_name, phone, id_card_image, profile_image)
      SELECT id, $3, $4, $5, $6, $7 FROM new_account
      RETURNING *;
    `;
    await pool.query(query, [email, passwordHash, citizenId, name, phone, idCardImage || null, profileImage || null]);
    res.status(201).json({ message: 'สมัครสมาชิกบุคคลภายนอกสำเร็จเรียบร้อย' });
  } catch (error) {
    console.error('Register Outsider Error:', error.message);
    res.status(500).json({ message: 'อีเมล/รหัสบัตรประชาชน นี้ถูกใช้ไปแล้ว หรือไม่สามารถบันทึกได้' });
  }
});

// ===========================================================================
// เข้าสู่ระบบ (Login)
// ===========================================================================
app.post('/api/login', async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const { password } = req.body;
  if (!email || !password) return res.status(400).json({ message: 'กรุณากรอกอีเมลและรหัสผ่าน' });

  try {
    const query = `
      SELECT
        a.id, a.email, a.account_type, a.password_hash, a.is_active,
        s.student_id, s.full_name AS student_name, s.faculty AS student_faculty, s.major, s.phone AS student_phone,
        t.teacher_id, t.full_name AS teacher_name, t.faculty AS teacher_faculty, t.department AS teacher_department, t.phone AS teacher_phone,
        e.citizen_id, e.full_name AS external_name, e.phone AS external_phone
      FROM accounts a
      LEFT JOIN students s ON a.id = s.account_id
      LEFT JOIN teachers t ON a.id = t.account_id
      LEFT JOIN externals e ON a.id = e.account_id
      WHERE LOWER(a.email) = $1
      LIMIT 1
    `;
    const accountResult = await pool.query(query, [email]);
    if (accountResult.rows.length === 0) {
      return res.status(401).json({ message: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' });
    }

    const account = accountResult.rows[0];
    if (!account.is_active) {
      return res.status(403).json({ message: 'บัญชีนี้ถูกระงับการใช้งาน' });
    }

    const hash = account.password_hash || '';
    const isPasswordMatch = hash.startsWith('$')
      ? await bcrypt.compare(password, hash)
      : password === hash;
    if (!isPasswordMatch) {
      return res.status(401).json({ message: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' });
    }

    let userData = { accountId: account.id, email: account.email, role: account.account_type };

    if (account.account_type === 'student') {
      userData = {
        ...userData,
        student_id: account.student_id,
        full_name: account.student_name,
        faculty: account.student_faculty,
        major: account.major,
        phone: account.student_phone,
      };
    } else if (account.account_type === 'teacher') {
      userData = {
        ...userData,
        teacher_id: account.teacher_id,
        full_name: account.teacher_name,
        faculty: account.teacher_faculty,
        department: account.teacher_department,
        phone: account.teacher_phone,
      };
    } else if (account.account_type === 'external') {
      userData = {
        ...userData,
        citizen_id: account.citizen_id,
        full_name: account.external_name,
        phone: account.external_phone,
      };
    }

    res.status(200).json({ message: 'เข้าสู่ระบบสำเร็จ', role: account.account_type, user: userData });
  } catch (error) {
    console.error('Login Error:', error.message);
    res.status(500).json({ message: 'เซิร์ฟเวอร์มีปัญหา ไม่สามารถเข้าสู่ระบบได้' });
  }
});

app.post('/api/login-staff', async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const { password } = req.body;
  if (!email || !password) return res.status(400).json({ message: 'กรุณากรอกอีเมลและรหัสผ่าน' });

  try {
    const query = `
      SELECT
        a.id, a.email, a.account_type, a.password_hash, a.is_active,
        a.can_manage_inventory, a.can_manage_fitness,
        st.full_name
      FROM accounts a
      LEFT JOIN staff st ON a.id = st.account_id
      WHERE LOWER(a.email) = $1 AND a.account_type = 'staff'
      LIMIT 1
    `;
    const accountResult = await pool.query(query, [email]);
    if (accountResult.rows.length === 0) {
      return res.status(401).json({ message: 'อีเมลเจ้าหน้าที่ไม่ถูกต้อง หรือไม่มีสิทธิ์เข้าถึง' });
    }

    const account = accountResult.rows[0];
    if (!account.is_active) {
      return res.status(403).json({ message: 'บัญชีเจ้าหน้าที่นี้ถูกระงับการใช้งาน' });
    }

    const hash = account.password_hash || '';
    const isPasswordMatch = hash.startsWith('$')
      ? await bcrypt.compare(password, hash)
      : password === hash;
    if (!isPasswordMatch) {
      return res.status(401).json({ message: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' });
    }

    res.status(200).json({
      message: 'เข้าสู่ระบบเจ้าหน้าที่สำเร็จ',
      role: account.account_type,
      user: {
        accountId: account.id,
        email: account.email,
        canManageInventory: account.can_manage_inventory,
        canManageFitness: account.can_manage_fitness,
        full_name: account.full_name || '',
        department: '',
      },
    });
  } catch (error) {
    console.error('Login Staff Error:', error.message);
    res.status(500).json({ message: 'เซิร์ฟเวอร์มีปัญหา ไม่สามารถเข้าสู่ระบบได้' });
  }
});

app.post('/api/login-admin', async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const { password } = req.body;
  if (!email || !password) return res.status(400).json({ message: 'กรุณากรอกอีเมลและรหัสผ่าน' });

  try {
    const query = `
      SELECT
        a.id, a.email, a.account_type, a.password_hash, a.is_active,
        a.can_manage_users,
        ad.full_name
      FROM accounts a
      LEFT JOIN admins ad ON a.id = ad.account_id
      WHERE LOWER(a.email) = $1 AND a.account_type = 'admin'
      LIMIT 1
    `;
    const accountResult = await pool.query(query, [email]);
    if (accountResult.rows.length === 0) {
      return res.status(401).json({ message: 'อีเมลผู้ดูแลระบบไม่ถูกต้อง หรือไม่มีสิทธิ์เข้าถึง' });
    }

    const account = accountResult.rows[0];
    if (!account.is_active) {
      return res.status(403).json({ message: 'บัญชีผู้ดูแลระบบนี้ถูกระงับการใช้งาน' });
    }

    const hash = account.password_hash || '';
    const isPasswordMatch = hash.startsWith('$')
      ? await bcrypt.compare(password, hash)
      : password === hash;
    if (!isPasswordMatch) {
      return res.status(401).json({ message: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' });
    }

    res.status(200).json({
      message: 'เข้าสู่ระบบผู้ดูแลระบบสำเร็จ',
      role: account.account_type,
      user: {
        accountId: account.id,
        email: account.email,
        name: account.full_name || 'Super Admin',
        canManageUsers: account.can_manage_users,
      },
    });
  } catch (error) {
    console.error('Login Admin Error:', error.message);
    res.status(500).json({ message: 'เซิร์ฟเวอร์มีปัญหา ไม่สามารถเข้าสู่ระบบได้' });
  }
});

// ===========================================================================
// สแกนสมาชิก ยืม-คืนอุปกรณ์ และฟิตเนส
// ===========================================================================
app.get('/api/users/scan/:code', async (req, res) => {
  const { code } = req.params;
  try {
    const query = `
      SELECT
        a.id AS account_id,
        a.account_type,
        s.student_id, s.full_name AS student_name, s.profile_image AS student_img,
        t.teacher_id, t.full_name AS teacher_name, t.profile_image AS teacher_img,
        e.citizen_id, e.full_name AS external_name, e.profile_image AS external_img
      FROM accounts a
      LEFT JOIN students s ON a.id = s.account_id
      LEFT JOIN teachers t ON a.id = t.account_id
      LEFT JOIN externals e ON a.id = e.account_id
      WHERE s.student_id = $1 OR t.teacher_id = $1 OR e.citizen_id = $1 OR a.id::text = $1
      LIMIT 1
    `;
    const result = await pool.query(query, [code]);
    if (result.rows.length === 0) return res.status(404).json({ message: 'ไม่พบข้อมูลสมาชิก' });

    const user = result.rows[0];
    const settingsResult = await pool.query('SELECT fitness_fee_student, fitness_fee_external FROM system_settings LIMIT 1');
    const settings = settingsResult.rows[0] || { fitness_fee_student: 5, fitness_fee_external: 20 };

    let roleTh = 'บุคคลภายนอก';
    let name = user.external_name;
    let codeId = user.citizen_id;
    let fee = settings.fitness_fee_external;
    let profileImg = user.external_img;

    if (user.account_type === 'student') {
      roleTh = 'นักศึกษา';
      name = user.student_name;
      codeId = user.student_id;
      fee = settings.fitness_fee_student;
      profileImg = user.student_img;
    } else if (user.account_type === 'teacher') {
      roleTh = 'อาจารย์';
      name = user.teacher_name;
      codeId = user.teacher_id;
      fee = settings.fitness_fee_external;
      profileImg = user.teacher_img;
    }

    res.status(200).json({
      id: user.account_id,
      account_id: user.account_id,
      name,
      role: user.account_type,
      role_th: roleTh,
      code_id: codeId,
      fee,
      avatar: profileImg || '',
    });
  } catch (error) {
    console.error('Scan User Error:', error.message);
    res.status(500).json({ message: 'เกิดข้อผิดพลาดในการดึงข้อมูล' });
  }
});

app.post('/api/borrow', async (req, res) => {
  const client = await pool.connect();
  try {
    const borrower_id = req.body.borrower_account_id || req.body.account_id || req.body.user_id;
    const inv_id = req.body.inventory_id || req.body.item_id || req.body.equipment_id;
    const req_qty = parseInt(req.body.qty || req.body.amount || req.body.borrowed_qty, 10) || 1;
    const processed_by = req.body.processed_by || req.body.staff_id || null;
    const promised_return_date = req.body.promised_return_date && String(req.body.promised_return_date).trim() !== ''
      ? req.body.promised_return_date
      : null;

    if (!borrower_id || !inv_id) {
      return res.status(400).json({ message: 'ข้อมูลไม่ครบถ้วน (รหัสผู้ใช้ หรือ รหัสอุปกรณ์สูญหาย)' });
    }
    if (req_qty <= 0) {
      return res.status(400).json({ message: 'จำนวนที่ยืมต้องมากกว่า 0' });
    }

    await client.query('BEGIN');

    const userCheck = await client.query(
      `SELECT a.id AS account_id
       FROM accounts a
       LEFT JOIN students s ON a.id = s.account_id
       LEFT JOIN teachers t ON a.id = t.account_id
       LEFT JOIN externals e ON a.id = e.account_id
       WHERE a.id::text = $1 OR s.id::text = $1 OR s.student_id = $1 OR t.teacher_id = $1 OR e.citizen_id = $1
       LIMIT 1`,
      [String(borrower_id)]
    );
    if (userCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'ไม่พบข้อมูลผู้ใช้งานในระบบ' });
    }
    const realAccountId = userCheck.rows[0].account_id;

    // ตรวจสอบรายการค้างคืนที่ยังไม่ครบ
    const pendingCheck = await client.query(
      `SELECT t.id
       FROM transactions t
       WHERE t.borrower_account_id = $1
         AND t.status = 'กำลังยืม'
         AND GREATEST(t.qty - COALESCE((
           SELECT SUM(tr.return_qty) FROM transaction_returns tr WHERE tr.transaction_id = t.id
         ), 0), 0) > 0
       LIMIT 1`,
      [realAccountId]
    );
    if (pendingCheck.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'ไม่สามารถยืมเพิ่มได้ เนื่องจากมีอุปกรณ์ที่ยังไม่ได้ส่งคืน' });
    }

    // ล็อกและตรวจจำนวนสต็อกพร้อมยืม
    const invCheck = await client.query(
      `SELECT id, stock FROM inventory
       WHERE id = $1 AND (active = TRUE OR active IS NULL) AND deleted_at IS NULL
       FOR UPDATE`,
      [inv_id]
    );
    if (invCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'ไม่พบอุปกรณ์นี้ในคลัง' });
    }
    if (parseInt(invCheck.rows[0].stock, 10) < req_qty) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: `อุปกรณ์ในคลังไม่เพียงพอ (คงเหลือ ${invCheck.rows[0].stock} ชิ้น)` });
    }

    // หักสต็อกอุปกรณ์และบันทึกรายการยืม
    await client.query(
      'UPDATE inventory SET stock = stock - $1, updated_at = now() WHERE id = $2',
      [req_qty, inv_id]
    );

    await client.query(
      `INSERT INTO transactions (borrower_account_id, inventory_id, qty, borrow_date, promised_return_date, processed_by, status)
       VALUES ($1, $2, $3, CURRENT_DATE, COALESCE($4::date, CURRENT_DATE + INTERVAL '1 day'), $5, 'กำลังยืม')`,
      [realAccountId, inv_id, req_qty, promised_return_date, processed_by]
    );

    await client.query('COMMIT');
    res.status(201).json({ message: 'บันทึกการยืมอุปกรณ์สำเร็จ!' });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Borrow Error:', error.message);
    res.status(500).json({ message: 'เกิดข้อผิดพลาด: ' + error.message });
  } finally {
    client.release();
  }
});

app.get('/api/returns/pending/:account_id', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         t.id AS transaction_id,
         t.inventory_id,
         GREATEST(t.qty - COALESCE((
           SELECT SUM(tr.return_qty) FROM transaction_returns tr WHERE tr.transaction_id = t.id
         ), 0), 0)::INT AS borrowed_qty,
         t.qty AS original_qty,
         t.created_at AS borrow_date,
         inv.item_name
       FROM transactions t
       JOIN inventory inv ON t.inventory_id = inv.id
       WHERE t.borrower_account_id = $1
         AND t.status = 'กำลังยืม'
         AND GREATEST(t.qty - COALESCE((
           SELECT SUM(tr.return_qty) FROM transaction_returns tr WHERE tr.transaction_id = t.id
         ), 0), 0) > 0
       ORDER BY t.created_at DESC
       LIMIT 1`,
      [req.params.account_id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'ไม่มีรายการค้างคืน' });
    res.status(200).json(result.rows[0]);
  } catch (error) {
    console.error('Pending Return Error:', error.message);
    res.status(500).json({ message: 'ดึงข้อมูลค้างคืนไม่สำเร็จ' });
  }
});

app.post('/api/return', async (req, res) => {
  const { transaction_id, normal_qty, broken_qty, new_expected_date, damage_note } = req.body;
  const received_by = req.body.received_by || req.body.staff_id || null;
  const normal = parseInt(normal_qty, 10) || 0;
  const broken = parseInt(broken_qty, 10) || 0;
  const returnQty = normal + broken;

  if (!transaction_id) return res.status(400).json({ message: 'ไม่พบรหัสรายการยืม' });
  if (normal < 0 || broken < 0 || returnQty <= 0) {
    return res.status(400).json({ message: 'กรุณาระบุจำนวนอุปกรณ์ที่คืนให้ถูกต้อง' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const txRes = await client.query(
      'SELECT * FROM transactions WHERE id = $1 FOR UPDATE',
      [transaction_id]
    );
    if (txRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'ไม่พบรายการยืมนี้' });
    }
    const tx = txRes.rows[0];
    if (tx.status === 'คืนแล้ว') {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'รายการนี้ถูกบันทึกคืนครบแล้ว' });
    }

    const returnedRes = await client.query(
      'SELECT COALESCE(SUM(return_qty), 0)::INT AS returned_qty FROM transaction_returns WHERE transaction_id = $1',
      [transaction_id]
    );
    const outstandingBefore = tx.qty - returnedRes.rows[0].returned_qty;

    if (outstandingBefore <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'รายการนี้ไม่มียอดค้างคืนแล้ว' });
    }
    if (returnQty > outstandingBefore) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: `จำนวนที่คืนเกินยอดค้างคืน (ค้างคืน ${outstandingBefore} ชิ้น)` });
    }

    // 1. บันทึกการคืนลง transaction_returns (1 แถวต่อรอบการคืน)
    await client.query(
      `INSERT INTO transaction_returns (transaction_id, return_qty, damaged_qty, damage_note, received_by, returned_at)
       VALUES ($1, $2, $3, $4, $5, now())`,
      [transaction_id, returnQty, broken, damage_note || null, received_by]
    );

    // 2. เพิ่มสต็อกปกติเข้า inventory.stock และยอดชำรุดเข้า inventory.damaged_stock
    await client.query(
      `UPDATE inventory
       SET stock = stock + $1,
           damaged_stock = damaged_stock + $2,
           updated_at = now()
       WHERE id = $3`,
      [normal, broken, tx.inventory_id]
    );

    // 3. เมื่อคืนครบแล้วปรับ status = 'คืนแล้ว' และบันทึกวันเวลาที่คืนจริง
    const remaining = outstandingBefore - returnQty;
    if (remaining <= 0) {
      await client.query(
        `UPDATE transactions SET status = 'คืนแล้ว', return_date = now() WHERE id = $1`,
        [transaction_id]
      );
    } else if (new_expected_date && String(new_expected_date).trim() !== '') {
      await client.query(
        `UPDATE transactions SET promised_return_date = $1, status = 'กำลังยืม' WHERE id = $2`,
        [new_expected_date, transaction_id]
      );
    }

    await client.query('COMMIT');
    res.status(200).json({ message: 'บันทึกส่งคืนสำเร็จ', remaining_qty: Math.max(remaining, 0) });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Return Error:', error.message);
    res.status(500).json({ message: 'บันทึกการคืนไม่สำเร็จ' });
  } finally {
    client.release();
  }
});

app.post('/api/fitness-usage', async (req, res) => {
  const { user_account_id, service_fee, payment_type, staff_id } = req.body;
  if (!['cash', 'qr'].includes(payment_type)) {
    return res.status(400).json({ message: 'วิธีชำระเงินไม่ถูกต้อง (ต้องเป็น cash หรือ qr)' });
  }
  try {
    await pool.query(
      `INSERT INTO fitness (user_account_id, service_fee, payment_type, processed_by)
       VALUES ($1, $2, $3, $4)`,
      [user_account_id, service_fee, payment_type, staff_id || null]
    );
    res.status(201).json({ message: 'บันทึกการเข้าใช้ฟิตเนสสำเร็จ' });
  } catch (error) {
    console.error('Fitness Usage Error:', error.message);
    res.status(500).json({ message: 'ไม่สามารถบันทึกได้' });
  }
});

// ===========================================================================
// รายชื่อสมาชิก ประวัติ และรายงาน
// ===========================================================================
app.get('/api/members', async (req, res) => {
  try {
    const query = `
      SELECT a.id, a.account_type, a.email, a.created_at, s.student_id AS code, s.full_name AS name, 'นักศึกษา' AS role, s.faculty, s.major, s.phone
      FROM accounts a JOIN students s ON a.id = s.account_id WHERE a.account_type = 'student'
      UNION ALL
      SELECT a.id, a.account_type, a.email, a.created_at, t.teacher_id AS code, t.full_name AS name, 'อาจารย์' AS role, t.faculty, t.department AS major, t.phone
      FROM accounts a JOIN teachers t ON a.id = t.account_id WHERE a.account_type = 'teacher'
      UNION ALL
      SELECT a.id, a.account_type, a.email, a.created_at, e.citizen_id AS code, e.full_name AS name, 'บุคคลภายนอก' AS role, '-' AS faculty, '-' AS major, e.phone
      FROM accounts a JOIN externals e ON a.id = e.account_id WHERE a.account_type = 'external'
      ORDER BY created_at DESC
    `;
    const result = await pool.query(query);
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Members Error:', error.message);
    res.status(500).json({ message: 'ดึงข้อมูลไม่สำเร็จ' });
  }
});

app.get('/api/reports/dashboard', async (req, res) => {
  try {
    const [borrowRes, pendingRes, popularRes, fitnessRes] = await Promise.all([
      pool.query(`
        SELECT
          t.id AS transaction_id,
          a.email,
          COALESCE(s.full_name, te.full_name, e.full_name, a.email) AS member_name,
          inv.item_name AS equipment,
          CASE WHEN tr.damaged_qty > 0 THEN 'ชำรุด' ELSE 'ใช้งาน' END AS equipment_status,
          tr.return_qty AS amount,
          tr.damaged_qty,
          t.created_at AS borrow_date,
          tr.returned_at AS return_date,
          t.promised_return_date AS expected_return_date
        FROM transaction_returns tr
        JOIN transactions t ON tr.transaction_id = t.id
        JOIN inventory inv ON t.inventory_id = inv.id
        LEFT JOIN accounts a ON t.borrower_account_id = a.id
        LEFT JOIN students s ON t.borrower_account_id = s.account_id
        LEFT JOIN teachers te ON t.borrower_account_id = te.account_id
        LEFT JOIN externals e ON t.borrower_account_id = e.account_id
        ORDER BY tr.returned_at DESC
        LIMIT 50
      `),
      pool.query(`
        SELECT
          t.id AS transaction_id,
          a.email,
          COALESCE(s.full_name, te.full_name, e.full_name, a.email) AS member_name,
          inv.item_name AS equipment,
          'ใช้งาน' AS equipment_status,
          t.qty AS amount,
          GREATEST(t.qty - COALESCE((
            SELECT SUM(tr.return_qty) FROM transaction_returns tr WHERE tr.transaction_id = t.id
          ), 0), 0)::INT AS pending_amount,
          t.created_at AS borrow_date,
          t.promised_return_date AS expected_return_date,
          t.last_notified_date
        FROM transactions t
        JOIN inventory inv ON t.inventory_id = inv.id
        LEFT JOIN accounts a ON t.borrower_account_id = a.id
        LEFT JOIN students s ON t.borrower_account_id = s.account_id
        LEFT JOIN teachers te ON t.borrower_account_id = te.account_id
        LEFT JOIN externals e ON t.borrower_account_id = e.account_id
        WHERE t.status = 'กำลังยืม'
          AND GREATEST(t.qty - COALESCE((
            SELECT SUM(tr.return_qty) FROM transaction_returns tr WHERE tr.transaction_id = t.id
          ), 0), 0) > 0
        ORDER BY t.created_at ASC
      `),
      pool.query(`
        SELECT
          c.name AS category_name,
          inv.item_name AS equipment,
          COUNT(t.id)::INT AS borrow_count
        FROM transactions t
        JOIN inventory inv ON t.inventory_id = inv.id
        LEFT JOIN equipment_categories c ON inv.category_id = c.id
        GROUP BY c.name, inv.item_name
        ORDER BY borrow_count DESC
        LIMIT 10
      `),
      pool.query(`
        SELECT
          COALESCE(s.full_name, te.full_name, e.full_name, a.email) AS member_name,
          a.account_type AS role,
          f.check_in_time,
          f.service_fee,
          f.payment_type
        FROM fitness f
        JOIN accounts a ON f.user_account_id = a.id
        LEFT JOIN students s ON a.id = s.account_id
        LEFT JOIN teachers te ON a.id = te.account_id
        LEFT JOIN externals e ON a.id = e.account_id
        ORDER BY f.check_in_time DESC
        LIMIT 50
      `),
    ]);

    res.status(200).json({
      borrowReport: borrowRes.rows,
      pendingReport: pendingRes.rows,
      popularReport: popularRes.rows,
      fitnessReport: fitnessRes.rows,
    });
  } catch (error) {
    console.error('Reports Dashboard Error:', error.message);
    res.status(500).json({ message: 'ดึงข้อมูลรายงานไม่สำเร็จ' });
  }
});

app.get('/api/history/:account_id', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         t.id,
         inv.item_name AS equipment,
         t.qty AS amount,
         t.created_at AS borrow_date,
         t.return_date,
         t.promised_return_date AS expected_return_date,
         t.status,
         COALESCE((
           SELECT SUM(tr.return_qty) FROM transaction_returns tr WHERE tr.transaction_id = t.id
         ), 0)::INT AS returned_qty,
         CASE
           WHEN EXISTS (
             SELECT 1 FROM transaction_returns tr
             WHERE tr.transaction_id = t.id AND tr.damaged_qty > 0
           ) THEN 'ชำรุด'
           ELSE 'ใช้งาน'
         END AS equipment_status
       FROM transactions t
       JOIN inventory inv ON t.inventory_id = inv.id
       WHERE t.borrower_account_id = $1
       ORDER BY t.created_at DESC`,
      [req.params.account_id]
    );
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('History Error:', error.message);
    res.status(500).json({ message: 'ดึงข้อมูลประวัติไม่สำเร็จ' });
  }
});

app.get('/api/fitness-history/:account_id', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, check_in_time, service_fee, payment_type
       FROM fitness
       WHERE user_account_id = $1
       ORDER BY check_in_time DESC`,
      [req.params.account_id]
    );
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Fitness History Error:', error.message);
    res.status(500).json({ message: 'ดึงข้อมูลประวัติไม่สำเร็จ' });
  }
});

app.post('/api/change-password', async (req, res) => {
  const { accountId, oldPassword, newPassword } = req.body;
  if (!accountId || !oldPassword || !newPassword) {
    return res.status(400).json({ message: 'กรุณากรอกข้อมูลให้ครบถ้วน' });
  }
  try {
    const accountResult = await pool.query('SELECT id, password_hash FROM accounts WHERE id = $1', [accountId]);
    if (accountResult.rows.length === 0) return res.status(404).json({ message: 'ไม่พบบัญชีผู้ใช้งาน' });

    const hash = accountResult.rows[0].password_hash || '';
    const isPasswordMatch = hash.startsWith('$')
      ? await bcrypt.compare(oldPassword, hash)
      : oldPassword === hash;
    if (!isPasswordMatch) return res.status(400).json({ message: 'รหัสผ่านเดิมไม่ถูกต้อง' });

    const newPasswordHash = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE accounts SET password_hash = $1 WHERE id = $2', [newPasswordHash, accountId]);
    res.status(200).json({ message: 'อัปเดตรหัสผ่านสำเร็จ' });
  } catch (error) {
    console.error('Change Password Error:', error.message);
    res.status(500).json({ message: 'เปลี่ยนรหัสผ่านไม่สำเร็จ' });
  }
});

// ===========================================================================
// สถิติและจัดการระบบสำหรับ Admin
// ===========================================================================
app.get('/api/admin/dashboard-stats', async (req, res) => {
  const { mode = 'daily', month = 'all' } = req.query;
  try {
    let fitFilter = 'DATE(check_in_time) = CURRENT_DATE';
    let transFilter = 'DATE(t.created_at) = CURRENT_DATE';
    let rawTransFilter = 'DATE(created_at) = CURRENT_DATE';

    if (mode === 'monthly') {
      if (month === 'all') {
        fitFilter = 'EXTRACT(YEAR FROM check_in_time) = EXTRACT(YEAR FROM CURRENT_DATE)';
        transFilter = 'EXTRACT(YEAR FROM t.created_at) = EXTRACT(YEAR FROM CURRENT_DATE)';
        rawTransFilter = 'EXTRACT(YEAR FROM created_at) = EXTRACT(YEAR FROM CURRENT_DATE)';
      } else {
        const m = parseInt(month, 10);
        if (isNaN(m) || m < 1 || m > 12) {
          return res.status(400).json({ message: 'เดือนที่เลือกไม่ถูกต้อง' });
        }
        fitFilter = `EXTRACT(YEAR FROM check_in_time) = EXTRACT(YEAR FROM CURRENT_DATE) AND EXTRACT(MONTH FROM check_in_time) = ${m}`;
        transFilter = `EXTRACT(YEAR FROM t.created_at) = EXTRACT(YEAR FROM CURRENT_DATE) AND EXTRACT(MONTH FROM t.created_at) = ${m}`;
        rawTransFilter = `EXTRACT(YEAR FROM created_at) = EXTRACT(YEAR FROM CURRENT_DATE) AND EXTRACT(MONTH FROM created_at) = ${m}`;
      }
    }

    let chartQuery = '';
    if (mode === 'daily') {
      chartQuery = `SELECT EXTRACT(HOUR FROM check_in_time) AS label_val, COUNT(*) AS count FROM fitness WHERE ${fitFilter} GROUP BY label_val`;
    } else if (month === 'all') {
      chartQuery = `SELECT EXTRACT(MONTH FROM check_in_time) AS label_val, COUNT(*) AS count FROM fitness WHERE ${fitFilter} GROUP BY label_val`;
    } else {
      chartQuery = `SELECT EXTRACT(DAY FROM check_in_time) AS label_val, COUNT(*) AS count FROM fitness WHERE ${fitFilter} GROUP BY label_val`;
    }

    const [fitnessRes, borrowRes, pendingRes, overdueRes, popularEqRes, chartRes] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*) AS total_users,
          COALESCE(SUM(service_fee), 0) AS total_revenue,
          COALESCE(SUM(CASE WHEN payment_type = 'cash' THEN service_fee ELSE 0 END), 0) AS cash,
          COALESCE(SUM(CASE WHEN payment_type = 'qr' THEN service_fee ELSE 0 END), 0) AS qr
        FROM fitness
        WHERE ${fitFilter}
      `),
      pool.query(`SELECT COALESCE(SUM(qty), 0) AS total FROM transactions WHERE ${rawTransFilter}`),
      pool.query(`
        SELECT COALESCE(SUM(GREATEST(t.qty - COALESCE((
          SELECT SUM(tr.return_qty) FROM transaction_returns tr WHERE tr.transaction_id = t.id
        ), 0), 0)), 0) AS total
        FROM transactions t
        WHERE t.status = 'กำลังยืม'
      `),
      pool.query(`
        SELECT COUNT(*) AS total
        FROM transactions t
        WHERE t.status = 'กำลังยืม'
          AND DATE(t.promised_return_date) < CURRENT_DATE
          AND GREATEST(t.qty - COALESCE((
            SELECT SUM(tr.return_qty) FROM transaction_returns tr WHERE tr.transaction_id = t.id
          ), 0), 0) > 0
      `),
      pool.query(`
        SELECT inv.item_name AS label, SUM(t.qty) AS value
        FROM transactions t
        JOIN inventory inv ON t.inventory_id = inv.id
        WHERE ${transFilter}
        GROUP BY inv.item_name
        ORDER BY value DESC
        LIMIT 5
      `),
      pool.query(chartQuery),
    ]);

    let chartBar = [];
    let peakUsage = { label: '-', value: 0 };

    if (mode === 'daily') {
      chartBar = [
        { label: '07:00', value: 0 },
        { label: '09:00', value: 0 },
        { label: '11:00', value: 0 },
        { label: '13:00', value: 0 },
        { label: '15:00', value: 0 },
        { label: '17:00', value: 0 },
        { label: '19:00', value: 0 },
        { label: '21:00', value: 0 },
      ];
      chartRes.rows.forEach((row) => {
        const h = parseInt(row.label_val, 10);
        const slotIndex = chartBar.findIndex((c) => parseInt(c.label.split(':')[0], 10) === (h % 2 !== 0 ? h : h - 1));
        if (slotIndex !== -1) chartBar[slotIndex].value += parseInt(row.count, 10);
      });
    } else if (month === 'all') {
      const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
      chartBar = months.map((m) => ({ label: m, value: 0 }));
      chartRes.rows.forEach((row) => {
        const mIndex = parseInt(row.label_val, 10) - 1;
        if (chartBar[mIndex]) chartBar[mIndex].value += parseInt(row.count, 10);
      });
    } else {
      chartBar = Array.from({ length: 31 }, (_, i) => ({ label: `${i + 1}`, value: 0 }));
      chartRes.rows.forEach((row) => {
        const dIndex = parseInt(row.label_val, 10) - 1;
        if (chartBar[dIndex]) chartBar[dIndex].value += parseInt(row.count, 10);
      });
    }

    chartBar.forEach((c) => {
      if (c.value > peakUsage.value) peakUsage = { label: c.label, value: c.value };
    });

    res.status(200).json({
      fitnessUsers: parseInt(fitnessRes.rows[0].total_users, 10),
      revenue: parseFloat(fitnessRes.rows[0].total_revenue),
      cash: parseFloat(fitnessRes.rows[0].cash),
      qr: parseFloat(fitnessRes.rows[0].qr),
      borrowed: parseInt(borrowRes.rows[0].total, 10),
      notReturned: parseInt(pendingRes.rows[0].total, 10),
      overdue: parseInt(overdueRes.rows[0].total, 10),
      chartBar,
      peakUsage,
      popularEquipment: popularEqRes.rows.map((r) => ({ label: r.label, value: parseInt(r.value, 10) })),
    });
  } catch (error) {
    console.error('Admin Dashboard Stats Error:', error.message);
    res.status(500).json({ message: 'ดึงข้อมูลสถิติไม่สำเร็จ' });
  }
});

app.get('/api/admin/users', async (req, res) => {
  try {
    const query = `
      SELECT
        a.id,
        a.email,
        a.account_type,
        a.is_active,
        a.can_borrow,
        a.can_manage_inventory,
        a.can_manage_users,
        a.can_manage_fitness,
        a.can_manage_fitness AS can_access_fitness,
        COALESCE(s.full_name, te.full_name, e.full_name, st.full_name, ad.full_name) AS full_name,
        TO_CHAR(a.created_at, 'YYYY-MM-DD') AS register_date
      FROM accounts a
      LEFT JOIN students s ON a.id = s.account_id
      LEFT JOIN teachers te ON a.id = te.account_id
      LEFT JOIN externals e ON a.id = e.account_id
      LEFT JOIN staff st ON a.id = st.account_id
      LEFT JOIN admins ad ON a.id = ad.account_id
      ORDER BY a.created_at DESC
    `;
    const result = await pool.query(query);
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Admin Users Error:', error.message);
    res.status(500).json({ message: 'ดึงข้อมูลไม่สำเร็จ' });
  }
});

app.put('/api/admin/users/:id/permissions', async (req, res) => {
  const { id } = req.params;
  const { field, value } = req.body;

  const allowedFields = {
    is_active: 'is_active',
    is_verified: 'is_verified',
    can_borrow: 'can_borrow',
    can_manage_inventory: 'can_manage_inventory',
    can_manage_fitness: 'can_manage_fitness',
    can_access_fitness: 'can_manage_fitness',
    can_manage_users: 'can_manage_users',
  };
  const dbField = allowedFields[field];
  if (!dbField) {
    return res.status(400).json({ message: 'ไม่พบคอลัมน์สิทธิ์ที่อนุญาตให้แก้ไข' });
  }

  try {
    const result = await pool.query(
      `UPDATE accounts SET ${dbField} = $1 WHERE id = $2 RETURNING id`,
      [Boolean(value), id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'ไม่พบบัญชีผู้ใช้งาน' });
    res.status(200).json({ message: 'อัปเดตสิทธิ์สำเร็จ' });
  } catch (error) {
    console.error('Update Permissions Error:', error.message);
    res.status(500).json({ message: 'อัปเดตสิทธิ์ไม่สำเร็จ' });
  }
});

app.get('/api/admin/users/:id/detail', async (req, res) => {
  try {
    const query = `
      SELECT
        a.id, a.account_type,
        s.student_id, s.full_name AS student_name, s.faculty AS student_faculty, s.major, s.phone AS student_phone, s.profile_image AS student_img,
        te.teacher_id, te.full_name AS teacher_name, te.faculty AS teacher_faculty, te.department AS teacher_department, te.phone AS teacher_phone, te.profile_image AS teacher_img,
        e.citizen_id, e.full_name AS external_name, e.phone AS external_phone, e.id_card_image, e.profile_image AS external_img,
        st.full_name AS staff_name,
        ad.full_name AS admin_name
      FROM accounts a
      LEFT JOIN students s ON a.id = s.account_id
      LEFT JOIN teachers te ON a.id = te.account_id
      LEFT JOIN externals e ON a.id = e.account_id
      LEFT JOIN staff st ON a.id = st.account_id
      LEFT JOIN admins ad ON a.id = ad.account_id
      WHERE a.id = $1
    `;
    const result = await pool.query(query, [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ message: 'ไม่พบข้อมูลผู้ใช้' });

    const u = result.rows[0];
    res.status(200).json({
      phone: u.student_phone || u.teacher_phone || u.external_phone || '-',
      student_id: u.student_id || '',
      teacher_id: u.teacher_id || '',
      faculty: u.student_faculty || u.teacher_faculty || '',
      major: u.major || '',
      department: u.teacher_department || '',
      citizen_id: u.citizen_id || '',
      profile_image: u.student_img || u.teacher_img || u.external_img || '',
      id_card_image: u.id_card_image || '',
    });
  } catch (error) {
    console.error('Admin User Detail Error:', error.message);
    res.status(500).json({ message: 'เกิดข้อผิดพลาดในการดึงข้อมูล' });
  }
});

app.get('/api/admin/settings', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM system_settings LIMIT 1');
    let data = result.rows[0];
    if (!data) {
      const insertRes = await pool.query(
        `INSERT INTO system_settings (id, fitness_fee_student, fitness_fee_external, max_borrow_days, max_borrow_items, promptpay_no)
         VALUES (1, 5, 20, 7, 5, $1)
         RETURNING *`,
        ['0994150630']
      );
      data = insertRes.rows[0];
    } else if (!data.promptpay_no) {
      data.promptpay_no = '0994150630';
    }
    res.status(200).json(data);
  } catch (error) {
    console.error('Get Settings Error:', error.message);
    res.status(500).json({ message: 'ดึงข้อมูลไม่สำเร็จ' });
  }
});

app.put('/api/admin/settings', async (req, res) => {
  const {
    fitness_fee_student = 5,
    fitness_fee_external = 20,
    max_borrow_days = 7,
    max_borrow_items = 5,
    accept_qr = true,
    promptpay_no = '0994150630',
  } = req.body;

  try {
    const check = await pool.query('SELECT id FROM system_settings LIMIT 1');
    if (check.rows.length === 0) {
      await pool.query(
        `INSERT INTO system_settings (id, fitness_fee_student, fitness_fee_external, max_borrow_days, max_borrow_items, accept_qr, promptpay_no)
         VALUES (1, $1, $2, $3, $4, $5, $6)`,
        [
          parseInt(fitness_fee_student, 10) || 5,
          parseInt(fitness_fee_external, 10) || 20,
          parseInt(max_borrow_days, 10) || 7,
          parseInt(max_borrow_items, 10) || 5,
          Boolean(accept_qr),
          String(promptpay_no),
        ]
      );
    } else {
      await pool.query(
        `UPDATE system_settings
         SET fitness_fee_student = $1,
             fitness_fee_external = $2,
             max_borrow_days = $3,
             max_borrow_items = $4,
             accept_qr = $5,
             promptpay_no = $6
         WHERE id = $7`,
        [
          parseInt(fitness_fee_student, 10) || 5,
          parseInt(fitness_fee_external, 10) || 20,
          parseInt(max_borrow_days, 10) || 7,
          parseInt(max_borrow_items, 10) || 5,
          Boolean(accept_qr),
          String(promptpay_no),
          check.rows[0].id,
        ]
      );
    }
    res.status(200).json({ message: 'บันทึกสำเร็จ' });
  } catch (error) {
    console.error('Update Settings Error:', error.message);
    res.status(500).json({ message: 'อัปเดตไม่สำเร็จ' });
  }
});

// 🌟 ดึงกิจกรรมล่าสุดจาก View vw_dashboard_recent_activity (รวมยืม คืน และฟิตเนส)
app.get('/api/recent-activities', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM vw_dashboard_recent_activity ORDER BY activity_time DESC LIMIT 30`
    );
    const allActivities = result.rows.map((row) => {
      if (row.activity_type === 'fitness') {
        return {
          type: 'fitness',
          id: `fit_${row.reference_id}`,
          title: `เข้าฟิตเนส: ${row.member_name}`,
          detail: row.activity_status,
          date: row.activity_time,
          staffName: 'เจ้าหน้าที่',
        };
      }
      if (row.activity_type === 'return') {
        return {
          type: 'return',
          id: `ret_${row.reference_id}`,
          title: `คืนอุปกรณ์: ${row.member_name}`,
          detail: `${row.activity_status} ${row.detail} จำนวน ${row.quantity} ชิ้น`,
          date: row.activity_time,
          staffName: 'เจ้าหน้าที่',
        };
      }
      return {
        type: 'borrow',
        id: `bor_${row.reference_id}`,
        title: `ยืมอุปกรณ์: ${row.member_name}`,
        detail: `ยืม ${row.detail} จำนวน ${row.quantity} ชิ้น`,
        date: row.activity_time,
        staffName: 'เจ้าหน้าที่',
      };
    });
    res.json(allActivities);
  } catch (error) {
    console.error('Recent Activities Error:', error.message);
    res.status(500).json({ message: 'ไม่สามารถดึงข้อมูลประวัติได้' });
  }
});

app.post('/api/admin/create-staff', async (req, res) => {
  const { name, password, role } = req.body;
  const email = (req.body.email || '').trim().toLowerCase();
  const targetRole = role === 'admin' ? 'admin' : 'staff';

  if (!name || !email || !password) {
    return res.status(400).json({ message: 'กรุณากรอกข้อมูลให้ครบถ้วน' });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    if (targetRole === 'admin') {
      await pool.query(
        `WITH new_account AS (
           INSERT INTO accounts (account_type, email, password_hash, is_verified, can_manage_users, can_manage_inventory, can_manage_fitness)
           VALUES ('admin', $1, $2, TRUE, TRUE, TRUE, TRUE)
           RETURNING id
         )
         INSERT INTO admins (account_id, full_name)
         SELECT id, $3 FROM new_account`,
        [email, passwordHash, name]
      );
    } else {
      await pool.query(
        `WITH new_account AS (
           INSERT INTO accounts (account_type, email, password_hash, is_verified, can_manage_inventory, can_manage_fitness)
           VALUES ('staff', $1, $2, TRUE, TRUE, TRUE)
           RETURNING id
         )
         INSERT INTO staff (account_id, full_name)
         SELECT id, $3 FROM new_account`,
        [email, passwordHash, name]
      );
    }
    res.status(201).json({ message: 'สร้างบัญชีเจ้าหน้าที่เรียบร้อยแล้ว' });
  } catch (error) {
    console.error('Create Staff Error:', error.message);
    res.status(500).json({ message: 'อีเมลนี้ถูกใช้งานไปแล้ว หรือเกิดข้อผิดพลาด' });
  }
});

app.delete('/api/admin/users/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM accounts WHERE id = $1', [req.params.id]);
    res.status(200).json({ message: 'ลบผู้ใช้งานสำเร็จ' });
  } catch (error) {
    console.error('Delete User Error:', error.message);
    if (error.code === '23503') {
      return res.status(400).json({
        message: 'ไม่สามารถลบได้ เนื่องจากบัญชีนี้มีประวัติการยืม-คืนหรือฟิตเนสในระบบ (แนะนำให้ระงับการใช้งานแทน)',
      });
    }
    res.status(500).json({ message: 'ไม่สามารถลบผู้ใช้งานได้' });
  }
});

// ===========================================================================
// OCR & แจ้งเตือนเกินกำหนดคืน
// ===========================================================================
app.post('/api/ocr', async (req, res) => {
  try {
    const imageData = req.body.image || req.body.base64 || req.body.uri;
    if (!imageData) return res.status(400).json({ message: 'ไม่พบข้อมูลรูปภาพ', text: '' });
    const { data: { text } } = await Tesseract.recognize(imageData, 'tha');
    let citizenId = '';
    const idMatch = text.match(/(?:\d[ \.\-\_]*){13}/);
    if (idMatch) {
      citizenId = idMatch[0].replace(/[^\d]/g, '');
      if (citizenId.length > 13) citizenId = citizenId.substring(0, 13);
    }
    let fullName = '';
    const nameMatch = text.match(/(นาย|นาง|นางสาว|น\.ส\.)[\s\.\-\_]*([ก-๙]+)[\s\.\-\_]+([ก-๙]+)/);
    if (nameMatch) {
      fullName = `${nameMatch[1].replace(/[\s\.\-\_]/g, '')} ${nameMatch[2]} ${nameMatch[3]}`;
    } else {
      const fallbackMatch = text.match(/([ก-๙]{3,})[\s\.\-\_]+([ก-๙]{3,})/);
      if (fallbackMatch && !['ศาสนา', 'เกิดวันที่', 'ประเทศไทย', 'ชื่อตัว'].includes(fallbackMatch[1])) {
        fullName = `${fallbackMatch[1]} ${fallbackMatch[2]}`;
      }
    }
    res.status(200).json({ text: `CitizenID: ${citizenId} Name: ${fullName} \n\n${text}`, citizenId, fullName });
  } catch (error) {
    console.error('OCR Error:', error.message);
    res.status(500).json({ message: 'อ่านข้อความไม่สำเร็จ', text: '' });
  }
});

app.post('/api/notify-overdue', async (req, res) => {
  const { transaction_id, email, memberName, equipment } = req.body;
  if (!email) return res.status(400).json({ message: 'ไม่พบอีเมลของผู้ใช้ในระบบ' });

  try {
    await fetch(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      body: JSON.stringify({
        to: email,
        subject: `[แจ้งเตือน] เกินกำหนดส่งคืนอุปกรณ์กีฬา (${equipment})`,
        html: `
          <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #ccc; border-radius: 10px;">
            <h2 style="color: #EF4444;">แจ้งเตือนอุปกรณ์ค้างส่ง</h2>
            <p>เรียนคุณ <b>${memberName}</b>,</p>
            <p>ระบบพบว่าท่านยังไม่ได้ทำการส่งคืนอุปกรณ์ <b>${equipment}</b> ซึ่งขณะนี้เกินกำหนดระยะเวลาแล้ว</p>
            <p>รบกวนนำอุปกรณ์มาติดต่อคืนที่ศูนย์กีฬาโดยเร็วที่สุดครับ</p>
          </div>
        `,
      }),
    });

    if (transaction_id) {
      await pool.query('UPDATE transactions SET last_notified_date = CURRENT_TIMESTAMP WHERE id = $1', [transaction_id]);
    }

    res.status(200).json({ message: 'ส่งแจ้งเตือนสำเร็จ' });
  } catch (error) {
    console.error('Notify Error:', error);
    res.status(500).json({ message: 'ระบบส่งอีเมลขัดข้อง กรุณาลองใหม่' });
  }
});

// 🌟 Catch-all 404 (ปลอดภัยต่อ Express 5 / path-to-regexp)
app.use((req, res) => {
  res.status(404).json({ message: 'Endpoint not found' });
});

// 🌟 เปิดรับ Port บน Render
const PORT = process.env.PORT || 10000;
app.listen(PORT, '0.0.0.0', () => console.log(`✅ Backend รันที่พอร์ต ${PORT} บน 0.0.0.0`));
