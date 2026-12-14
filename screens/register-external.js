import React, { useState, useRef } from 'react';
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
  Modal,
  Dimensions
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { CameraView, useCameraPermissions } from 'expo-camera';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const PREFIX_OPTIONS = [
  { label: 'นาย', value: 'mr' },
  { label: 'นางสาว', value: 'ms' },
  { label: 'นาง', value: 'mrs' },
];

const CustomDropdown = ({ options, selectedValue, onSelect, placeholder }) => {
  const [isOpen, setIsOpen] = useState(false);
  const handleSelect = (value) => {
    onSelect(value);
    setIsOpen(false);
  };

  return (
    <View style={styles.dropdownContainer}>
      <TouchableOpacity
        style={styles.dropdown}
        onPress={() => setIsOpen(!isOpen)}
        activeOpacity={0.8}
      >
        <Text style={[styles.dropdownText, !selectedValue && { color: '#A0A0A0' }]}>
          {selectedValue ? options.find((o) => o.value === selectedValue)?.label : placeholder}
        </Text>
        <Ionicons
          name={isOpen ? 'chevron-up' : 'chevron-down'}
          size={20}
          color="#666"
        />
      </TouchableOpacity>

      {isOpen && (
        <View style={styles.dropdownList}>
          <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {options.map((item) => (
              <TouchableOpacity
                key={item.value}
                style={styles.dropdownItem}
                onPress={() => handleSelect(item.value)}
              >
                <Text style={styles.dropdownItemText}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
};

const InputField = ({ label, placeholder, isRequired, keyboardType, secureTextEntry, value, onChangeText }) => (
  <View style={styles.inputContainer}>
    <View style={styles.labelContainer}>
      <Text style={styles.labelText}>{label}</Text>
      {isRequired && <Text style={styles.requiredAsterisk}> *</Text>}
    </View>
    <TextInput
      style={styles.input}
      placeholder={placeholder}
      placeholderTextColor="#A0A0A0"
      keyboardType={keyboardType}
      secureTextEntry={secureTextEntry}
      value={value}
      onChangeText={onChangeText}
      autoCapitalize="none"
    />
  </View>
);

export default function RegisterOutsider({ navigation }) {
  const [profileImage, setProfileImage] = useState(null); 
  const [idCardImage, setIdCardImage] = useState(null); 
  
  // 🌟 กำหนดค่าเริ่มต้นตามข้อมูลที่ระบุ
  const [prefix, setPrefix] = useState('ms');
  const [citizenId, setCitizenId] = useState('1100401141591');
  const [name, setName] = useState('ยลดา พลนน');
  const [phone, setPhone] = useState('0994150630');
  const [email, setEmail] = useState('yphlnn255@gmail.com');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  
  const [isLoading, setIsLoading] = useState(false);

  const [popupVisible, setPopupVisible] = useState(false);
  const [popupType, setPopupType] = useState('success'); 
  const [popupMessage, setPopupMessage] = useState('');

  const [isCameraVisible, setIsCameraVisible] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef(null);
  const [facing, setFacing] = useState('back'); 

  const API_URL = 'https://rmutk-sport.onrender.com';

  const pickProfileImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['image'], 
      allowsEditing: true, 
      aspect: [1, 1], 
      quality: 0.8,
      base64: true,
    });
    
    if (!result.canceled && result.assets && result.assets.length > 0) {
      const rawBase64 = result.assets[0].base64;
      const fullImageUri = rawBase64.startsWith('data:image') 
        ? rawBase64 
        : `data:image/jpeg;base64,${rawBase64}`;
        
      setProfileImage(fullImageUri);
    }
  };

  const openCamera = async () => {
    if (!permission?.granted) {
      const { granted } = await requestPermission();
      if (!granted) {
        showPopup('error', 'กรุณาอนุญาตให้แอปพลิเคชันเข้าถึงกล้องถ่ายรูป');
        return;
      }
    }
    setIsCameraVisible(true);
  };

  // ถ่ายภาพบัตรประชาชนและเก็บรูปภาพไว้ โดยไม่ผ่านการอ่าน OCR
  const takePicture = async () => {
    if (cameraRef.current) {
      try {
        const photo = await cameraRef.current.takePictureAsync({ base64: true, quality: 0.8 });
        
        const rawBase64 = photo.base64;
        const base64Uri = rawBase64.startsWith('data:image') 
          ? rawBase64 
          : `data:image/jpeg;base64,${rawBase64}`;
        
        setIdCardImage(base64Uri);
        setIsCameraVisible(false); // ถ่ายเสร็จปิดกล้องทันที
      } catch (error) {
        console.error(error);
        showPopup('error', 'เกิดข้อผิดพลาดในการถ่ายรูป');
      }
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

  const handleRegister = async () => {
    if (!prefix || !citizenId || !name || !phone || !email || !password || !confirmPassword || !idCardImage) {
      showPopup('error', 'กรุณากรอกข้อมูลส่วนตัว รหัสผ่าน และถ่ายภาพบัตรให้ครบถ้วน');
      return;
    }

    if (password.length < 6) {
      showPopup('error', 'กรุณาตั้งรหัสผ่านอย่างน้อย 6 ตัวอักษร');
      return;
    }

    if (password !== confirmPassword) {
      showPopup('error', 'รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
      return;
    }

    setIsLoading(true);

    const cleanCitizenId = citizenId.replace(/[^0-9]/g, '');
    const cleanPhone = phone.replace(/[^0-9]/g, '');

    const outsiderData = {
      profileImage: profileImage, 
      profile_image: profileImage, 
      idCardImage: idCardImage, 
      id_card_image: idCardImage,
      prefix: prefix,
      citizenId: cleanCitizenId,
      citizen_id: cleanCitizenId,
      name: name,
      full_name: name,
      phone: cleanPhone,
      email: email.trim(),
      password: password,
    };

    try {
      const response = await fetch(`${API_URL}/api/register/outsider`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(outsiderData),
      });
      const result = await response.json();

      if (response.ok) {
        showPopup('success', 'ระบบได้บันทึกข้อมูลของคุณเรียบร้อยแล้ว คุณสามารถเข้าสู่ระบบได้ทันที');
      } else {
        showPopup('error', result.message || 'ไม่สามารถสมัครได้');
      }
    } catch (error) {
      showPopup('error', 'ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ได้');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
        <Ionicons name="arrow-back" size={24} color="#4B5563" />
        <Text style={styles.backText}>ย้อนกลับ</Text>
      </TouchableOpacity>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.formContainer}>
          
          <View style={styles.header}>
            <Text style={styles.headerTitle}>สมัครสมาชิก - บุคคลภายนอก</Text>
            <Text style={styles.headerSubtitle}>กรอกข้อมูลให้ครบถ้วนเพื่อสมัครใช้งานระบบ</Text>
          </View>

          <View style={styles.imagePickerContainer}>
            <TouchableOpacity style={styles.imagePickerCircle} onPress={pickProfileImage}>
              {profileImage ? (
                <Image source={{ uri: profileImage }} style={styles.profileImage} />
              ) : (
                <View style={styles.placeholderContainer}>
                  <Ionicons name="image-outline" size={40} color="#A0A0A0" />
                  <Text style={styles.imagePlaceholderText}>รูปโปรไฟล์</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.idCardRowContainer}>
            <View style={styles.idCardInputWrapper}>
              <View style={styles.labelContainer}>
                <Text style={styles.labelText}>รหัสบัตรประชาชน</Text>
                <Text style={styles.requiredAsterisk}> *</Text>
              </View>
              <TextInput
                style={styles.input}
                placeholder="เลข 13 หลัก"
                placeholderTextColor="#A0A0A0"
                keyboardType="numeric"
                value={citizenId}
                onChangeText={setCitizenId}
                maxLength={13}
              />
            </View>

            <View style={styles.idCardImageWrapper}>
              <View style={styles.labelContainer}>
                <Text style={styles.labelText}>ถ่ายภาพบัตร</Text>
                <Text style={styles.requiredAsterisk}> *</Text>
              </View>
              
              <TouchableOpacity 
                style={styles.idCardSmallPicker} 
                onPress={idCardImage ? () => setIdCardImage(null) : openCamera}
              >
                {idCardImage ? (
                  <>
                    <Image source={{ uri: idCardImage }} style={styles.idCardSmallImage} />
                    <View style={styles.deleteImageOverlay}>
                      <Ionicons name="trash" size={18} color="#FFF" />
                    </View>
                  </>
                ) : (
                  <View style={styles.placeholderContainer}>
                    <Ionicons name="camera-outline" size={22} color="#4B5563" />
                    <Text style={styles.imagePlaceholderTextSmall}>เปิดกล้อง</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>

          <View style={[styles.inputContainer, { zIndex: 200 }]}>
            <View style={styles.labelContainer}>
              <Text style={styles.labelText}>คำนำหน้า</Text>
              <Text style={styles.requiredAsterisk}> *</Text>
            </View>
            <CustomDropdown
              options={PREFIX_OPTIONS}
              selectedValue={prefix}
              onSelect={setPrefix}
              placeholder="เลือกคำนำหน้า"
            />
          </View>

          <InputField label="ชื่อ-นามสกุล" placeholder="เช่น นายสมชาย ใจดี" isRequired value={name} onChangeText={setName} />
          <InputField label="เบอร์โทรศัพท์" placeholder="08X-XXX-XXXX" isRequired keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <InputField label="Email" placeholder="example@gmail.com" isRequired keyboardType="email-address" value={email} onChangeText={setEmail} />
          <InputField
            label="ตั้งรหัสผ่านสำหรับเข้าสู่ระบบ"
            placeholder="อย่างน้อย 6 ตัวอักษร"
            isRequired
            secureTextEntry
            value={password}
            onChangeText={(val) => {
              setPassword(val);
              if (!val) setConfirmPassword('');
            }}
          />

          {password.trim().length > 0 && (
            <InputField
              label="ยืนยันรหัสผ่าน"
              placeholder="กรอกรหัสผ่านอีกครั้ง"
              isRequired
              secureTextEntry
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />
          )}

          <TouchableOpacity style={styles.registerButton} onPress={handleRegister} disabled={isLoading}>
            {isLoading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.registerButtonText}>สมัครสมาชิก</Text>}
          </TouchableOpacity>

        </View>
      </ScrollView>

      {/* Modal กล้องสำหรับถ่ายภาพบัตร */}
      <Modal visible={isCameraVisible} animationType="fade" transparent={true}>
        <View style={styles.popupCameraOverlay}>
          <View style={styles.popupCameraBox}>
            
            <View style={styles.popupHeader}>
              <Text style={styles.popupTitle}>ถ่ายภาพบัตรประชาชน</Text>
              <TouchableOpacity onPress={() => setIsCameraVisible(false)}>
                <Ionicons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>

            <View style={styles.popupCameraViewContainer}>
              <CameraView 
                key={facing} 
                ref={cameraRef} 
                style={styles.cameraFrame} 
                facing={facing} 
                autofocus="on" 
                mirror={false}
              />
              <View style={styles.idCardGuideFrame} />
            </View>

            <View style={styles.popupFooter}>
              <TouchableOpacity 
                style={styles.popupFlipBtn} 
                onPress={() => setFacing(f => f === 'back' ? 'front' : 'back')}
              >
                <Ionicons name="camera-reverse-outline" size={24} color="#4B5563" />
              </TouchableOpacity>

              <TouchableOpacity 
                style={styles.popupCaptureBtn} 
                onPress={takePicture} 
              >
                <Ionicons name="camera" size={28} color="#FFF" />
                <Text style={styles.popupCaptureText}>ถ่ายภาพ</Text>
              </TouchableOpacity>

              <View style={{ width: 44 }} />
            </View>

          </View>
        </View>
      </Modal>

      {/* Modal ป๊อบอัพแสดงผลการทำงาน */}
      <Modal transparent={true} visible={popupVisible} animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Ionicons 
              name={popupType === 'success' ? 'checkmark-circle' : 'close-circle'} 
              size={65} 
              color={popupType === 'success' ? '#1E8E3E' : '#D93025'} 
            />
            <Text style={styles.modalTitle}>
              {popupType === 'success' ? 'สำเร็จ' : 'แจ้งเตือน'}
            </Text>
            <Text style={styles.modalMessage}>{popupMessage}</Text>
            
            <TouchableOpacity 
              style={[styles.btnModalOK, popupType === 'error' && { backgroundColor: '#F59E0B' }]} 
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
  profileImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  
  idCardRowContainer: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 20 },
  idCardInputWrapper: { flex: 1, marginRight: 15 },
  idCardImageWrapper: { width: 100 }, 
  idCardSmallPicker: { height: 50, backgroundColor: '#F0F0F0', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 10, overflow: 'hidden', position: 'relative' },
  idCardSmallImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  deleteImageOverlay: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.5)', width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' },
  
  imagePlaceholderTextSmall: { fontSize: 11, color: '#4B5563', marginTop: 2 },
  
  placeholderContainer: { alignItems: 'center', justifyContent: 'center' },
  imagePlaceholderText: { fontSize: 12, color: '#A0A0A0', marginTop: 8 },
  
  inputContainer: { width: '100%', marginBottom: 20 },
  labelContainer: { flexDirection: 'row', marginBottom: 8 },
  labelText: { fontSize: 16, fontWeight: '500', color: '#333' },
  requiredAsterisk: { color: 'red' },
  input: { height: 50, borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 10, paddingHorizontal: 15, backgroundColor: '#F9F9F9', fontSize: 16, color: '#333' },

  dropdownContainer: { position: 'relative' },
  dropdown: { flexDirection: 'row', height: 50, borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 10, paddingHorizontal: 15, backgroundColor: '#F9F9F9', alignItems: 'center', justifyContent: 'space-between' },
  dropdownText: { fontSize: 16, color: '#333' },
  dropdownList: { position: 'absolute', top: 55, left: 0, right: 0, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 10, maxHeight: 160, elevation: 5, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4 },
  dropdownItem: { padding: 15, borderBottomWidth: 1, borderBottomColor: '#F0F0F0' },
  dropdownItemText: { fontSize: 16, color: '#333' },
  
  registerButton: { width: '100%', height: 55, backgroundColor: '#00A87E', borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 10, marginBottom: 30 },
  registerButtonText: { fontSize: 18, fontWeight: 'bold', color: 'white' },

  popupCameraOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  popupCameraBox: { width: Math.min(SCREEN_WIDTH * 0.9, 400), backgroundColor: '#FFF', borderRadius: 16, padding: 20, elevation: 5 },
  
  popupHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 },
  popupTitle: { fontSize: 18, fontWeight: 'bold', color: '#333' },
  
  popupCameraViewContainer: { width: '100%', height: 250, borderRadius: 12, overflow: 'hidden', position: 'relative', backgroundColor: '#000' },
  cameraFrame: { width: '100%', height: '100%' },
  
  idCardGuideFrame: { position: 'absolute', top: 20, bottom: 20, left: 15, right: 15, borderWidth: 2, borderColor: 'rgba(255,255,255,0.5)', borderRadius: 8, borderStyle: 'dashed' },

  popupFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20 },
  popupFlipBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#F0F0F0', justifyContent: 'center', alignItems: 'center' },
  
  popupCaptureBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#00A87E', paddingVertical: 12, paddingHorizontal: 25, borderRadius: 30, elevation: 2 },
  popupCaptureText: { color: '#FFF', fontSize: 16, fontWeight: 'bold', marginLeft: 8 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  modalBox: { width: 300, backgroundColor: '#FFF', borderRadius: 16, padding: 25, alignItems: 'center', elevation: 5 },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#333', marginTop: 10, marginBottom: 8 },
  modalMessage: { fontSize: 15, color: '#666', textAlign: 'center', marginBottom: 20, lineHeight: 22 },
  btnModalOK: { backgroundColor: '#00A87E', paddingVertical: 12, paddingHorizontal: 30, borderRadius: 8, width: '100%', alignItems: 'center' },
  btnModalOKText: { color: '#FFF', fontSize: 16, fontWeight: 'bold' },
});
