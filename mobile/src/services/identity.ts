import AsyncStorage from "@react-native-async-storage/async-storage";

export interface Profile {
  id: string;
  name: string;
  phone: string;
  emergencyContact: string;
  shareRisks: boolean; // ortak haritaya katkı (açık rıza)
}

const KEY = "yolgozu.profile";

export async function loadProfile(): Promise<Profile> {
  const raw = await AsyncStorage.getItem(KEY);
  if (raw) return JSON.parse(raw);
  const p: Profile = {
    id: Math.random().toString(36).slice(2, 10),
    name: "",
    phone: "",
    emergencyContact: "",
    shareRisks: true,
  };
  await saveProfile(p);
  return p;
}

export const saveProfile = (p: Profile) => AsyncStorage.setItem(KEY, JSON.stringify(p));
