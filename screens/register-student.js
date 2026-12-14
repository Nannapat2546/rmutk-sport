import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  Platform,
  Image,
  ActivityIndicator,
  Modal
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';

const MEMBER_TYPE_OPTIONS = [
  { label: 'นักศึกษา', value: 'student' },
  { label: 'อาจารย์', value: 'lecturer' },
];

const PREFIX_OPTIONS = {
  student: [
    { label: 'นาย', value: 'mr' },
    { label: 'นางสาว', value: 'ms' },
    { label: 'นาง', value: 'mrs' },
  ],
  lecturer: [
    { label: 'อาจารย์', value: 'aj' },
    { label: 'ผศ.', value: 'asst_prof' },
    { label: 'รศ.', value: 'assoc_prof' },
    { label: 'ศ.', value: 'prof' },
    { label: 'ดร.', value: 'dr' },
    { label: 'ผศ. ดร.', value: 'asst_prof_dr' },
    { label: 'รศ. ดร.', value: 'assoc_prof_dr' },
    { label: 'ศ. ดร.', value: 'prof_dr' },
    { label: 'นาย', value: 'mr' },
    { label: 'นางสาว', value: 'ms' },
    { label: 'นาง', value: 'mrs' },
  ],
};

const FACULTY_OPTIONS = [
  { label: 'คณะศิลปศาสตร์', value: 'arts' },
  { label: 'คณะวิทยาศาสตร์และเทคโนโลยี', value: 'science' },
  { label: 'คณะครุศาสตร์อุตสาหกรรม', value: 'industrial_education' },
  { label: 'คณะวิศวกรรมศาสตร์', value: 'engineering' },
  { label: 'คณะบริหารธุรกิจ', value: 'business' },
  { label: 'คณะเทคโนโลยีคหกรรมศาสตร์', value: 'home_economics' },
  { label: 'คณะอุตสาหกรรมสิ่งทอ', value: 'textile' },
  { label: 'วิทยาลัยนานาชาติ', value: 'international_college' },
  { label: 'สถาบันวิทยาศาสตร์ นวัตกรรมและวัฒนธรรม', value: 'isic' },
];

const MAJOR_OPTIONS = {
  arts: [
    { label: 'ภาษาอังกฤษเพื่อการสื่อสารสากล', value: 'english' },
    { label: 'ภาษาจีนเพื่อการสื่อสาร', value: 'chinese' },
    { label: 'ภาษาญี่ปุ่น', value: 'japanese' },
    { label: 'การท่องเที่ยว', value: 'tourism' },
    { label: 'การโรงแรม', value: 'hotel' },
  ],
  science: [
    { label: 'วิทยาการคอมพิวเตอร์', value: 'cs' },
    { label: 'เทคโนโลยีสารสนเทศ', value: 'it' },
    { label: 'เคมี', value: 'chemistry' },
    { label: 'ฟิสิกส์', value: 'physics' },
    { label: 'คณิตศาสตร์', value: 'math' },
    { label: 'วิทยาศาสตร์และเทคโนโลยีการอาหาร', value: 'food_science' },
  ],
  industrial_education: [
    { label: 'ครุศาสตร์อุตสาหกรรม (เครื่องกล)', value: 'te_me' },
    { label: 'ครุศาสตร์อุตสาหกรรม (อุตสาหการ)', value: 'te_ie' },
  ],
  engineering: [
    { label: 'วิศวกรรมเครื่องกล', value: 'me' },
    { label: 'วิศวกรรมไฟฟ้า', value: 'ee' },
    { label: 'วิศวกรรมคอมพิวเตอร์', value: 'ce' },
    { label: 'วิศวกรรมโยธา', value: 'civil' },
    { label: 'วิศวกรรมอุตสาหการ', value: 'ie' },
    { label: 'วิศวกรรมเคมี', value: 'che' },
    { label: 'วิศวกรรมสำรวจ', value: 'se' },
    { label: 'วิศวกรรมอิเล็กทรอนิกส์และโทรคมนาคม', value: 'electronic' },
  ],
  business: [
    { label: 'การบัญชี', value: 'acc' },
    { label: 'ระบบสารสนเทศ', value: 'is' },
    { label: 'การตลาด', value: 'marketing' },
    { label: 'การจัดการ', value: 'management' },
    { label: 'การเงิน', value: 'finance' },
    { label: 'ธุรกิจระหว่างประเทศ', value: 'international_business' },
  ],
  home_economics: [
    { label: 'อาหารและโภชนาการ', value: 'food_nutrition' },
    { label: 'การออกแบบแฟชั่น', value: 'fashion' },
    { label: 'การศึกษาปฐมวัย', value: 'early_childhood' },
  ],
  textile: [
    { label: 'วิศวกรรมสิ่งทอ', value: 'textile_eng' },
    { label: 'การออกแบบสิ่งทอ', value: 'textile_design' },
    { label: 'เทคโนโลยีเสื้อผ้า', value: 'garment' },
  ],
  international_college: [
    { label: 'บริหารธุรกิจ (นานาชาติ)', value: 'ic_biz' },
    { label: 'การท่องเที่ยว (นานาชาติ)', value: 'ic_tourism' },
  ],
  isic: [
    { label: 'นวัตกรรมและวัฒนธรรม', value: 'innovation' },
  ],
};

const InputField = ({ label, placeholder, isRequired, keyboardType, secureTextEntry, value, onChangeText, editable = true }) => (
  <View style={styles.inputContainer}>
    <View style={styles.labelContainer}>
      <Text style={styles.labelText}>{label}</Text>
      {isRequired && <Text style={styles.requiredAsterisk}> *</Text>}
    </View>
    <TextInput
      style={[styles.input, !editable && styles.inputDisabled]}
      placeholder={placeholder}
      placeholderTextColor="#A0A0A0"
      keyboardType={keyboardType}
      secureTextEntry={secureTextEntry}
      value={value}
      onChangeText={onChangeText}
      editable={editable}
      autoCapitalize="none"
    />
  </View>
);

const CustomDropdown = ({ options, selectedValue, onSelect, placeholder, disabled }) => {
  const [isOpen, setIsOpen] = useState(false);
  const handleSelect = (value) => { onSelect(value); setIsOpen(false); };

  return (
    <View style={styles.dropdownContainer}>
      <TouchableOpacity
        style={[styles.dropdown, disabled && styles.dropdownDisabled]}
        onPress={() => !disabled && setIsOpen(!isOpen)}
        activeOpacity={0.8}
      >
        <Text style={[styles.dropdownText, (!selectedValue || disabled) && { color: '#A0A0A0' }]}>
          {selectedValue ? options.find(o => o.value === selectedValue)?.label : placeholder}
        </Text>
        <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={20} color={disabled ? "#ccc" : "#666"} />
      </TouchableOpacity>

      {isOpen && !disabled && (
        <View style={styles.dropdownList}>
          <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {options.map((item) => (
              <TouchableOpacity key={item.value} style={styles.dropdownItem} onPress={() => handleSelect(item.value)}>
                <Text style={styles.dropdownItemText}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
};

export default function RegisterStudent({ navigation }) {
  const [profileImage, setProfileImage] = useState(null);

  const [memberType, setMemberType] = useState('student'); // 'student' | 'lecturer'
  const [prefix, setPrefix] = useState('ms');

  const [studentId, setStudentId] = useState('655021000089');
  const [name, setName] = useState('นันท์นภัส');
  const [selectedFaculty, setSelectedFaculty] = useState('science');
  const [selectedMajor, setSelectedMajor] = useState('it');
  const [phone, setPhone] = useState('0807780787');
  const [email, setEmail] = useState('655021000089@mail.rmutk.ac.th');

  const [otpCode, setOtpCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // สำหรับนักศึกษา: 0 = ขอ OTP, 1 = ยืนยัน OTP, 2 = ตั้งรหัสผ่าน & สมัคร
  // สำหรับอาจารย์: 0 = กรอกรหัสผ่านก่อนขอ OTP, 1 = กรอกรหัสยืนยัน OTP, 2 = ยืนยัน OTP แล้วพร้อมสมัคร
  const [verificationStep, setVerificationStep] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

  const [popupVisible, setPopupVisible] = useState(false);
  const [popupType, setPopupType] = useState('success');
  const [popupMessage, setPopupMessage] = useState('');

  const API_URL = 'https://rmutk-sport.onrender.com';

  const handleMemberTypeChange = (val) => {
    setMemberType(val);
    setPrefix(null);
    setVerificationStep(0);
    setOtpCode('');
    setPassword('');
    setConfirmPassword('');
    if (val === 'lecturer') {
      setStudentId('');
      setEmail('');
    } else {
      setStudentId('655021000089');
      setEmail('655021000089@mail.rmutk.ac.th');
    }
  };

  const handleFacultyChange = (val) => {
    setSelectedFaculty(val);
    setSelectedMajor(null);
  };

  const pickImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
      base64: true,
    });
    if (!result.canceled) {
      const imageBase64 = `data:image/jpeg;base64,${result.assets[0].base64}`;
      setProfileImage(imageBase64);
    }
  };

  const showPopup = (type, message) => {
    setPopupType(type);
    setPopupMessage(message);
    setPopupVisible(true);
  };

  const closePopup = () => {
    setPopupVisible(false);
    if (popupType === 'success' && popupMessage.includes('ระบบได้บันทึกข้อมูล')) {
      navigation.goBack();
    }
  };

  const requestOtp = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail.endsWith('@mail.rmutk.ac.th')) {
      showPopup('error', 'กรุณาใช้อีเมลของมหาวิทยาลัย (@mail.rmutk.ac.th)');
      return;
    }

    if (!studentId) {
      showPopup(
        'error',
        memberType === 'student'
          ? 'กรุณากรอกรหัสนักศึกษาก่อนขอรหัส OTP'
          : 'กรุณากรอกรหัสประจำตัวอาจารย์ / บุคลากรก่อนขอรหัส OTP'
      );
      return;
    }

    if (memberType === 'student') {
      const emailPrefix = cleanEmail.split('@')[0];
      if (emailPrefix !== studentId) {
        showPopup('error', 'อีเมลต้องตรงกับรหัสนักศึกษาของคุณ');
        return;
      }
    }

    if (memberType === 'lecturer') {
      if (!prefix || !name || !selectedFaculty || !selectedMajor || !phone) {
        showPopup('error', 'กรุณากรอกข้อมูลส่วนตัวให้ครบถ้วนก่อนตั้งรหัสผ่านและขอรหัสยืนยัน');
        return;
      }
      if (!password || password.length < 6) {
        showPopup('error', 'กรุณาตั้งรหัสผ่านอย่างน้อย 6 ตัวอักษร');
        return;
      }
      if (password !== confirmPassword) {
        showPopup('error', 'รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
        return;
      }
    }

    setIsLoading(true);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    try {
      const payload =
        memberType === 'student'
          ? { email: cleanEmail, type: 'student', studentId: studentId }
          : { email: cleanEmail, type: 'lecturer', lecturerId: studentId };

      const response = await fetch(`${API_URL}/api/request-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      clearTimeout(timeoutId);
      const result = await response.json();

      if (response.ok) {
        showPopup('success', 'ส่งรหัส otp ไปที่อีเมล โปรดตรวจสอบในกล่องจดหมายอีเมล');
        setVerificationStep(1);
      } else {
        showPopup('error', result.message || 'ไม่สามารถส่งอีเมลได้');
      }
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError') {
        showPopup('error', 'เซิร์ฟเวอร์ตอบกลับช้า (อาจกำลังตื่นจากโหมดประหยัดพลังงาน)\n\nกรุณารอประมาณ 30 วินาที แล้วกด "ขอรหัส OTP" ใหม่อีกครั้งครับ');
      } else {
        showPopup('error', 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ต');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const verifyOtp = async () => {
    if (otpCode.length !== 6) {
      showPopup('error', 'กรุณากรอกรหัส OTP 6 หลัก');
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), otp: otpCode }),
      });
      const result = await response.json();

      if (response.ok) {
        setVerificationStep(2);
      } else {
        showPopup('error', result.message || 'รหัส OTP ไม่ถูกต้อง');
      }
    } catch (error) {
      showPopup('error', 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegister = async () => {
    if (!memberType || !prefix || !studentId || !name || !selectedFaculty || !selectedMajor || !phone || !password) {
      showPopup('error', 'กรุณากรอกข้อมูลและตั้งรหัสผ่านให้ครบถ้วน');
      return;
    }

    if (memberType === 'lecturer' && password !== confirmPassword) {
      showPopup('error', 'รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
      return;
    }

    setIsLoading(true);
    const registerData =
      memberType === 'student'
        ? {
            profileImage: profileImage,
            memberType: memberType,
            prefix: prefix,
            studentId: studentId,
            name: name,
            faculty: selectedFaculty,
            major: selectedMajor,
            phone: phone,
            email: email.trim(),
            password: password,
            otp: otpCode
          }
        : {
            profileImage: profileImage,
            memberType: memberType,
            prefix: prefix,
            lecturerId: studentId,
            name: name,
            faculty: selectedFaculty,
            major: selectedMajor,
            phone: phone,
            email: email.trim(),
            password: password,
            otp: otpCode
          };

    const endpoint = memberType === 'student' ? '/api/register/student' : '/api/register/lecturer';

    try {
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(registerData),
      });

      const result = await response.json();

      if (response.ok) {
        showPopup('success', 'ระบบได้บันทึกข้อมูลของคุณเรียบร้อยแล้ว คุณสามารถเข้าสู่ระบบได้ทันที');
      } else {
        showPopup('error', result.message || 'มีข้อผิดพลาดบางอย่างเกิดขึ้น กรุณาลองใหม่');
      }
    } catch (error) {
      showPopup('error', 'ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ฐานข้อมูลได้ กรุณาลองใหม่อีกครั้งในภายหลัง');
    } finally {
      setIsLoading(false);
    }
  };

  const isLecturer = memberType === 'lecturer';
  const lockPersonalFields = isLecturer && verificationStep > 0;
  const lockEmailField = isLecturer ? verificationStep > 0 : verificationStep > 0;

  return (
    <SafeAreaView style={styles.container}>
      <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
        <Ionicons name="arrow-back" size={24} color="#4B5563" />
        <Text style={styles.backText}>ย้อนกลับ</Text>
      </TouchableOpacity>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.formContainer}>

          <View style={styles.header}>
            <Text style={styles.headerTitle}>
              {isLecturer ? 'สมัครสมาชิก - อาจารย์' : 'สมัครสมาชิก - นักศึกษา'}
            </Text>
            <Text style={styles.headerSubtitle}>กรอกข้อมูลให้ครบถ้วนเพื่อสมัครใช้งานระบบ</Text>
          </View>

          <View style={styles.imagePickerContainer}>
            <TouchableOpacity style={styles.imagePickerCircle} onPress={pickImage}>
              {profileImage ? (
                <Image source={{ uri: profileImage }} style={styles.profileImage} />
              ) : (
                <View style={styles.placeholderContainer}>
                  <Ionicons name="camera-outline" size={40} color="#A0A0A0" />
                  <Text style={styles.imagePlaceholderText}>เพิ่มรูปถ่าย</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          <View style={[styles.inputContainer, { zIndex: 300 }]}>
            <View style={styles.labelContainer}>
              <Text style={styles.labelText}>ประเภทสมาชิก</Text>
              <Text style={styles.requiredAsterisk}> *</Text>
            </View>
            <CustomDropdown
              options={MEMBER_TYPE_OPTIONS}
              selectedValue={memberType}
              onSelect={handleMemberTypeChange}
              placeholder="เลือกประเภทสมาชิก"
            />
          </View>

          <InputField
            label={isLecturer ? 'รหัสประจำตัวอาจารย์ / บุคลากร' : 'รหัสนักศึกษา'}
            placeholder={isLecturer ? 'กรอกรหัสประจำตัวอาจารย์ / บุคลากร' : 'เช่น 6550210000'}
            isRequired
            keyboardType="numeric"
            value={studentId}
            onChangeText={setStudentId}
            editable={!lockPersonalFields}
          />

          <View style={[styles.inputContainer, { zIndex: 250 }]}>
            <View style={styles.labelContainer}>
              <Text style={styles.labelText}>คำนำหน้า</Text>
              <Text style={styles.requiredAsterisk}> *</Text>
            </View>
            <CustomDropdown
              options={PREFIX_OPTIONS[memberType] || []}
              selectedValue={prefix}
              onSelect={setPrefix}
              placeholder="เลือกคำนำหน้า"
              disabled={lockPersonalFields}
            />
          </View>

          <InputField
            label="ชื่อ-นามสกุล"
            placeholder="กรอกชื่อ-นามสกุล"
            isRequired
            value={name}
            onChangeText={setName}
            editable={!lockPersonalFields}
          />

          <View style={[styles.groupedDropdownContainer, { zIndex: 100 }]}>
            <View style={styles.labelRow}>
              <View style={styles.dropdownColumn}><View style={styles.labelContainer}><Text style={styles.labelText}>คณะ</Text><Text style={styles.requiredAsterisk}> *</Text></View></View>
              <View style={styles.dropdownColumn}><View style={styles.labelContainer}><Text style={styles.labelText}>สาขาวิชา</Text><Text style={styles.requiredAsterisk}> *</Text></View></View>
            </View>
            <View style={styles.dropdownRow}>
              <View style={[styles.dropdownColumn, { zIndex: 200 }]}>
                <CustomDropdown
                  options={FACULTY_OPTIONS}
                  selectedValue={selectedFaculty}
                  onSelect={handleFacultyChange}
                  placeholder="เลือกคณะ"
                  disabled={lockPersonalFields}
                />
              </View>
              <View style={[styles.dropdownColumn, { zIndex: 100 }]}>
                <CustomDropdown
                  options={selectedFaculty ? MAJOR_OPTIONS[selectedFaculty] : []}
                  selectedValue={selectedMajor}
                  onSelect={setSelectedMajor}
                  placeholder="เลือกสาขา"
                  disabled={!selectedFaculty || lockPersonalFields}
                />
              </View>
            </View>
          </View>

          <InputField
            label="เบอร์โทรศัพท์"
            placeholder="08X-XXX-XXXX"
            isRequired
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
            editable={!lockPersonalFields}
          />

          <View style={styles.inputContainer}>
            <View style={styles.labelContainer}>
              <Text style={styles.labelText}>Email มหาวิทยาลัย</Text><Text style={styles.requiredAsterisk}> *</Text>
            </View>
            <View style={styles.rowInputGroup}>
              <TextInput
                style={[styles.input, { flex: 1 }, lockEmailField && styles.inputDisabled]}
                placeholder={isLecturer ? 'xxxxxx@mail.rmutk.ac.th' : '655xxxxxx@mail.rmutk.ac.th'}
                placeholderTextColor="#A0A0A0"
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                onChangeText={setEmail}
                editable={!lockEmailField}
              />
              {!isLecturer && verificationStep === 0 && (
                <TouchableOpacity style={styles.inlineButton} onPress={requestOtp} disabled={isLoading}>
                  {isLoading ? <ActivityIndicator color="#FFF" size="small" /> : <Text style={styles.inlineButtonText}>ขอรหัส OTP</Text>}
                </TouchableOpacity>
              )}
              {verificationStep === 2 && (
                <View style={styles.verifiedBadge}>
                  <Ionicons name="checkmark-circle" size={24} color="#00A87E" />
                  <Text style={{ color: '#00A87E', fontWeight: 'bold', marginLeft: 4 }}>ยืนยันแล้ว</Text>
                </View>
              )}
            </View>
          </View>

          {/* 🌟 ฝั่งอาจารย์: กรอกรหัสผ่าน + ยืนยันรหัสผ่าน ก่อนค่อยขึ้นรหัสยืนยัน (OTP) */}
          {isLecturer && verificationStep === 0 && (
            <>
              <View style={styles.groupedDropdownContainer}>
                <View style={styles.labelRow}>
                  <View style={styles.dropdownColumn}>
                    <View style={styles.labelContainer}>
                      <Text style={styles.labelText}>รหัสผ่าน</Text>
                      <Text style={styles.requiredAsterisk}> *</Text>
                    </View>
                  </View>
                  <View style={styles.dropdownColumn}>
                    <View style={styles.labelContainer}>
                      <Text style={styles.labelText}>ยืนยันรหัสผ่าน</Text>
                      <Text style={styles.requiredAsterisk}> *</Text>
                    </View>
                  </View>
                </View>
                <View style={styles.dropdownRow}>
                  <View style={styles.dropdownColumn}>
                    <TextInput
                      style={styles.input}
                      placeholder="รหัสผ่าน"
                      placeholderTextColor="#A0A0A0"
                      secureTextEntry
                      value={password}
                      onChangeText={setPassword}
                      autoCapitalize="none"
                    />
                  </View>
                  <View style={styles.dropdownColumn}>
                    <TextInput
                      style={styles.input}
                      placeholder="ยืนยันรหัสผ่าน"
                      placeholderTextColor="#A0A0A0"
                      secureTextEntry
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      autoCapitalize="none"
                    />
                  </View>
                </View>
              </View>

              <TouchableOpacity style={styles.registerButton} onPress={requestOtp} disabled={isLoading}>
                {isLoading ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.registerButtonText}>ขอรหัสยืนยัน</Text>
                )}
              </TouchableOpacity>
            </>
          )}

          {/* ช่องกรอกรหัสยืนยัน (OTP 6 หลัก) */}
          {verificationStep === 1 && (
            <View style={styles.inputContainer}>
              <View style={styles.labelContainer}>
                <Text style={styles.labelText}>รหัสยืนยัน (OTP 6 หลัก)</Text><Text style={styles.requiredAsterisk}> *</Text>
              </View>
              <View style={styles.rowInputGroup}>
                <TextInput
                  style={[styles.input, { flex: 1, backgroundColor: '#F9F9F9' }]}
                  placeholder="------"
                  keyboardType="numeric"
                  maxLength={6}
                  value={otpCode}
                  onChangeText={setOtpCode}
                />
                <TouchableOpacity style={[styles.inlineButton, { backgroundColor: '#F59E0B' }]} onPress={verifyOtp} disabled={isLoading}>
                  {isLoading ? <ActivityIndicator color="#FFF" size="small" /> : <Text style={styles.inlineButtonText}>ยืนยัน OTP</Text>}
                </TouchableOpacity>
              </View>
              <TouchableOpacity onPress={() => setVerificationStep(0)} style={{ marginTop: 8 }}>
                <Text style={{ color: '#00A87E', fontSize: 12, textDecorationLine: 'underline' }}>
                  {isLecturer ? 'แก้ไขข้อมูล / รหัสผ่าน หรือ ขอรหัสยืนยันใหม่' : 'เปลี่ยนอีเมล หรือ ขอรหัส OTP ใหม่'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* ฝั่งนักศึกษา: ตั้งรหัสผ่านหลังยืนยัน OTP แล้ว */}
          {!isLecturer && verificationStep === 2 && (
            <InputField
              label="ตั้งรหัสผ่านสำหรับเข้าสู่ระบบ"
              placeholder="อย่างน้อย 6 ตัวอักษร"
              isRequired
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
          )}

          {/* ปุ่มสมัครสมาชิกหลังยืนยัน OTP สำเร็จทั้ง 2 ประเภท */}
          {verificationStep === 2 && (
            <TouchableOpacity style={styles.registerButton} onPress={handleRegister} disabled={isLoading}>
              {isLoading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.registerButtonText}>สมัครสมาชิก</Text>}
            </TouchableOpacity>
          )}

        </View>
      </ScrollView>

      {/* ================= 🌟 Custom Pop-up ================= */}
      <Modal transparent={true} visible={popupVisible} animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Ionicons
              name={popupType === 'success' ? 'checkmark-circle' : 'close-circle'}
              size={65}
              color={popupType === 'success' ? '#1E8E3E' : '#D93025'}
            />
            <Text style={styles.modalTitle}>
              {popupType === 'success' ? 'สำเร็จ' : 'ข้อผิดพลาด'}
            </Text>
            <Text style={styles.modalMessage}>{popupMessage}</Text>

            <TouchableOpacity
              style={[styles.btnModalOK, popupType === 'error' && { backgroundColor: '#D93025' }]}
              onPress={closePopup}
            >
              <Text style={styles.btnModalOKText}>ตกลง</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  backButton: { flexDirection: 'row', alignItems: 'center', padding: 20, marginTop: Platform.OS === 'android' ? 20 : 0, alignSelf: 'flex-start', zIndex: 10 },
  backText: { fontSize: 16, color: '#4B5563', marginLeft: 8, fontWeight: '500' },
  scrollContent: { padding: 20, paddingTop: 10, alignItems: 'center' },
  formContainer: { width: '100%', maxWidth: 500 },
  header: { alignItems: 'center', marginBottom: 20, width: '100%' },
  headerTitle: { fontSize: 24, fontWeight: 'bold', color: '#333', marginBottom: 10 },
  headerSubtitle: { fontSize: 14, color: '#666', textAlign: 'center', paddingHorizontal: 10 },

  imagePickerContainer: { alignItems: 'center', marginBottom: 30 },
  imagePickerCircle: { width: 120, height: 120, borderRadius: 60, backgroundColor: '#F0F0F0', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#E0E0E0', overflow: 'hidden' },
  profileImage: { width: '100%', height: '100%' },
  placeholderContainer: { alignItems: 'center' },
  imagePlaceholderText: { fontSize: 12, color: '#A0A0A0', marginTop: 5 },

  inputContainer: { width: '100%', marginBottom: 20 },
  labelContainer: { flexDirection: 'row', marginBottom: 8 },
  labelText: { fontSize: 16, fontWeight: '500', color: '#333' },
  requiredAsterisk: { color: 'red' },
  input: { height: 50, borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 10, paddingHorizontal: 15, backgroundColor: '#F9F9F9', fontSize: 16, color: '#333' },
  inputDisabled: { backgroundColor: '#F3F4F6', color: '#6B7280' },

  rowInputGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inlineButton: { backgroundColor: '#00A87E', height: 50, paddingHorizontal: 20, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  inlineButtonText: { color: '#FFF', fontWeight: 'bold', fontSize: 14 },
  verifiedBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10 },

  groupedDropdownContainer: { width: '100%', marginBottom: 20 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', width: '100%', marginBottom: 8 },
  dropdownRow: { flexDirection: 'row', justifyContent: 'space-between', width: '100%' },
  dropdownColumn: { width: '47%' },
  dropdownContainer: { position: 'relative' },
  dropdown: { flexDirection: 'row', height: 50, borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 10, paddingHorizontal: 15, backgroundColor: '#F9F9F9', alignItems: 'center', justifyContent: 'space-between' },
  dropdownDisabled: { backgroundColor: '#F0F0F0', borderColor: '#E8E8E8' },
  dropdownText: { fontSize: 16, color: '#333' },
  dropdownList: { position: 'absolute', top: 55, left: 0, right: 0, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 10, maxHeight: 160, elevation: 5, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4 },
  dropdownItem: { padding: 15, borderBottomWidth: 1, borderBottomColor: '#F0F0F0' },
  dropdownItemText: { fontSize: 16, color: '#333' },

  registerButton: { width: '100%', height: 55, backgroundColor: '#00A87E', borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 10, marginBottom: 30 },
  registerButtonText: { fontSize: 18, fontWeight: 'bold', color: 'white' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  modalBox: { width: 300, backgroundColor: '#FFF', borderRadius: 16, padding: 25, alignItems: 'center', elevation: 5 },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#333', marginTop: 10, marginBottom: 8 },
  modalMessage: { fontSize: 15, color: '#666', textAlign: 'center', marginBottom: 20, lineHeight: 22 },
  btnModalOK: { backgroundColor: '#00A87E', paddingVertical: 12, paddingHorizontal: 30, borderRadius: 8, width: '100%', alignItems: 'center' },
  btnModalOKText: { color: '#FFF', fontSize: 16, fontWeight: 'bold' },
});
