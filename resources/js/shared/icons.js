// Lucide icons: only the icons we use are imported (smaller bundle)
import {
  createIcons, Apple, Sandwich, CakeSlice, CircleDot, Gamepad2, Droplets, Bath, BedDouble,
  Utensils, Sparkles, Moon, Heart, HeartPulse, Zap, ShoppingBag, Backpack, History,
  House, Info, LogIn, LogOut, UserPlus, Smile, Skull, Package, PawPrint, Plus, Check, X,
  Trophy, Play, Store, Brain, Meh, Frown, Thermometer, HeartCrack, MoveHorizontal, CircleCheck, TriangleAlert,
  Sun, BookHeart, Eye, HandHeart, Star, Compass, Lock, ArrowLeft, ChevronLeft, ChevronRight, ChefHat, Flower2, Puzzle, Menu, ChevronDown, EyeOff, Keyboard, Shuffle,
  Cookie, Lamp, CalendarDays, Circle, Settings, User,
} from 'lucide';

const icons = {
  Apple, Sandwich, CakeSlice, CircleDot, Gamepad2, Droplets, Bath, BedDouble, Utensils,
  Sparkles, Moon, Heart, HeartPulse, Zap, ShoppingBag, Backpack, History, House,
  Info, LogIn, LogOut, UserPlus, Smile, Skull, Package, PawPrint, Plus, Check, X, Trophy,
  Play, Store, Brain, Meh, Frown, Thermometer, HeartCrack, MoveHorizontal, CircleCheck, TriangleAlert,
  Sun, BookHeart, Eye, HandHeart, Star, Compass, Lock, ArrowLeft, ChevronLeft, ChevronRight, ChefHat, Flower2, Puzzle, Menu, ChevronDown, EyeOff, Keyboard, Shuffle,
  Cookie, Lamp, CalendarDays, Circle, Settings, User,
};

/** Turns every <i data-lucide="name"> of the page into an SVG icon. */
export function refreshIcons() {
  createIcons({ icons });
}
