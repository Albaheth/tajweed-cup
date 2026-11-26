import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export const Modal = ({ open, onClose, title, sub, width = 640, children, testId = "modal" }) => (
  <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
    <DialogContent dir="rtl" className="rounded-[28px] p-8 border-0 max-h-[90vh] overflow-y-auto" style={{ maxWidth: width, fontFamily: "Changa" }} data-testid={testId}>
      <DialogTitle className="text-2xl font-extrabold text-right">{title}</DialogTitle>
      <DialogDescription className={sub ? "text-right text-[#5B6660] -mt-1" : "sr-only"}>{sub || title}</DialogDescription>
      {children}
    </DialogContent>
  </Dialog>
);

export const Credentials = ({ username, password }) => (
  <div className="rounded-2xl p-5 bg-[#FBF1DA] flex gap-8" data-testid="credentials-box">
    <div><div className="text-xs text-[#8A6216] font-semibold">اسم المستخدم</div><div className="text-xl font-extrabold" dir="ltr" data-testid="credentials-username">{username}</div></div>
    <div><div className="text-xs text-[#8A6216] font-semibold">كلمة المرور</div><div className="text-xl font-extrabold" dir="ltr" data-testid="credentials-password">{password}</div></div>
  </div>
);
