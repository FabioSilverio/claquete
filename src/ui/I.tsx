/**
 * Icon set: Hugeicons stroke-rounded — the closest public match to the X.com / Grok look
 * (rounded caps, ~1.8px optical stroke). X's own glyphs aren't published under a usable license.
 */
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Add01Icon,
  ArrowRight01Icon,
  ArrowTurnBackwardIcon,
  BracketsIcon,
  Camera01Icon,
  Cancel01Icon,
  ClapperboardIcon,
  ComputerIcon,
  CpuIcon,
  Delete02Icon,
  Download04Icon,
  File02Icon,
  Idea01Icon,
  ListViewIcon,
  MagicWand01Icon,
  Moon02Icon,
  QuoteDownIcon,
  RepeatIcon,
  ScissorIcon,
  ServerStack01Icon,
  SidebarLeftIcon,
  SparklesIcon,
  Sun03Icon,
  TextAlignLeftIcon,
  Tick02Icon,
  Upload04Icon,
  UserIcon,
  Link01Icon,
  Heading01Icon,
  Heading02Icon,
  Heading03Icon,
  LeftToRightListBulletIcon,
  LeftToRightListNumberIcon,
  QuoteUpIcon,
  Image01Icon,
  Video01Icon,
  CursorPointer01Icon,
  Note01Icon,
  SolidLine01Icon,
  SquareLock01Icon,
  SourceCodeIcon,
  TextFontIcon,
  Copy01Icon,
  GoogleDriveIcon,
  CloudUploadIcon,
  CloudIcon,
  CloudSavingDone01Icon,
  CloudOffIcon,
  QuillWrite01Icon,
  ViewIcon,
  RefreshIcon,
  Logout01Icon,
  ArrowLeft01Icon,
  Share08Icon,
  Search01Icon,
  MinusSignIcon,
  Maximize01Icon,
  Minimize01Icon,
  Undo02Icon,
  Redo02Icon,
  TextBoldIcon,
  TextItalicIcon,
  TextUnderlineIcon,
} from "@hugeicons/core-free-icons";

type P = { size?: number; className?: string };
const make = (icon: IconSvgElement) =>
  function Icon({ size = 18, className }: P) {
    return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.8} color="currentColor" className={className} />;
  };

export const Camera = make(Camera01Icon);
export const Clapperboard = make(ClapperboardIcon);
export const Quote = make(QuoteDownIcon);
export const Parentheses = make(BracketsIcon);
export const Scissors = make(ScissorIcon);
export const TextLeft = make(TextAlignLeftIcon);
export const User = make(UserIcon);
export const Sparkles = make(SparklesIcon);
export const Cpu = make(CpuIcon);
export const Lightbulb = make(Idea01Icon);
export const Repeat = make(RepeatIcon);
export const Server = make(ServerStack01Icon);
export const Wand = make(MagicWand01Icon);
export const EnterKey = make(ArrowTurnBackwardIcon);
export const ArrowRight = make(ArrowRight01Icon);
export const Check = make(Tick02Icon);
export const X = make(Cancel01Icon);
export const Download = make(Download04Icon);
export const FileText = make(File02Icon);
export const Plus = make(Add01Icon);
export const Trash = make(Delete02Icon);
export const Upload = make(Upload04Icon);
export const ListOrdered = make(ListViewIcon);
export const Moon = make(Moon02Icon);
export const Sun = make(Sun03Icon);
export const SunMoon = make(ComputerIcon);
export const PanelLeft = make(SidebarLeftIcon);
export const LinkIcon = make(Link01Icon);
export const H1 = make(Heading01Icon);
export const H2 = make(Heading02Icon);
export const H3 = make(Heading03Icon);
export const ListBullet = make(LeftToRightListBulletIcon);
export const ListNumber = make(LeftToRightListNumberIcon);
export const QuoteBig = make(QuoteUpIcon);
export const ImageIcon = make(Image01Icon);
export const Video = make(Video01Icon);
export const Pointer = make(CursorPointer01Icon);
export const Note = make(Note01Icon);
export const Divider = make(SolidLine01Icon);
export const Lock = make(SquareLock01Icon);
export const Code = make(SourceCodeIcon);
export const Paragraph = make(TextFontIcon);
export const Copy = make(Copy01Icon);
export const Drive = make(GoogleDriveIcon);
export const CloudUp = make(CloudUploadIcon);
export const Cloud = make(CloudIcon);
export const CloudDone = make(CloudSavingDone01Icon);
export const CloudOff = make(CloudOffIcon);
export const Quill = make(QuillWrite01Icon);
export const Eye = make(ViewIcon);
export const Refresh = make(RefreshIcon);
export const Logout = make(Logout01Icon);
export const Back = make(ArrowLeft01Icon);
export const Share = make(Share08Icon);
export const Search = make(Search01Icon);
export const Minus = make(MinusSignIcon);
export const Maximize = make(Maximize01Icon);
export const Minimize = make(Minimize01Icon);
export const Undo = make(Undo02Icon);
export const Redo = make(Redo02Icon);
export const BoldIcon = make(TextBoldIcon);
export const ItalicIcon = make(TextItalicIcon);
export const UnderlineIcon = make(TextUnderlineIcon);
